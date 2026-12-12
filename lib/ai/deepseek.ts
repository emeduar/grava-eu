import { ProviderError } from "@/lib/providers/errors";
import { meetingAnalysisSchema, type AnalysisInput } from "./schema";
import { buildAnalysisMessages } from "./prompt";
import { buildOpenAiJsonSchema, errorForStatus } from "./openai";
import type { LlmProvider, LlmResult } from "./provider";

/**
 * Provedor DeepSeek via Chat Completions (POST /chat/completions), formato
 * compatível com a OpenAI. A DeepSeek não tem Structured Outputs com schema
 * estrito: usamos o "JSON Output" (`response_format: json_object`), mandamos o
 * JSON Schema dentro do prompt e validamos a resposta com zod.
 * Modelos e preços: https://api-docs.deepseek.com/quick_start/pricing
 */

export const DEFAULT_DEEPSEEK_MODEL = "deepseek-flash";
export const DEEPSEEK_BASE_URL = "https://api.deepseek.com";
const DEFAULT_MAX_TOKENS = 32_000;
const DEFAULT_TIMEOUT_MS = 5 * 60_000;

export function buildDeepSeekRequestBody(
  input: AnalysisInput,
  opts: { model: string; maxTokens?: number },
): Record<string, unknown> {
  const { system, user } = buildAnalysisMessages(input);
  // A DeepSeek exige a palavra "json" no prompt para o modo JSON.
  const format = `Responda com um único objeto JSON válido, sem texto antes ou depois, seguindo exatamente este JSON Schema (todos os campos são obrigatórios; use null ou lista vazia quando não houver informação):
${JSON.stringify(buildOpenAiJsonSchema())}`;
  return {
    model: opts.model,
    messages: [
      { role: "system", content: `${system}\n\n${format}` },
      { role: "user", content: user },
    ],
    response_format: { type: "json_object" },
    max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
    stream: false,
  };
}

type ChatBody = {
  id?: string;
  choices?: { finish_reason?: string | null; message?: { content?: string | null; refusal?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
};

/** Lê a resposta do Chat Completions e devolve a análise já validada. */
export function parseDeepSeekResponse(body: ChatBody): Omit<LlmResult, "requestId"> {
  const choice = body.choices?.[0];
  if (!choice) {
    throw new ProviderError("provider_invalid_response", "O serviço de IA devolveu uma resposta vazia.", true);
  }
  if (choice.finish_reason === "length") {
    throw new ProviderError(
      "provider_incomplete",
      "A conversa é longa demais para gerar a análise completa de uma vez.",
      false,
    );
  }
  if (choice.finish_reason === "content_filter") {
    throw new ProviderError(
      "provider_content_filter",
      "O serviço de IA bloqueou o conteúdo desta conversa e não gerou a análise.",
      false,
    );
  }
  if (choice.message?.refusal) {
    throw new ProviderError("provider_refusal", "O serviço de IA se recusou a analisar esta conversa.", false);
  }
  // No modo JSON a DeepSeek às vezes devolve só espaços: tratamos como falha temporária.
  const text = (choice.message?.content ?? "").trim();
  if (!text) {
    throw new ProviderError("provider_invalid_response", "O serviço de IA devolveu uma resposta vazia.", true);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProviderError("provider_invalid_response", "O serviço de IA devolveu uma resposta inválida.", true);
  }
  const parsed = meetingAnalysisSchema.safeParse(json);
  if (!parsed.success) {
    throw new ProviderError(
      "provider_invalid_response",
      "O serviço de IA devolveu uma resposta fora do formato.",
      true,
    );
  }
  const usage = body.usage
    ? { inputTokens: body.usage.prompt_tokens ?? 0, outputTokens: body.usage.completion_tokens ?? 0 }
    : null;
  return { analysis: parsed.data, usage };
}

function deepSeekError(status: number): ProviderError {
  if (status === 402) {
    return new ProviderError(
      "provider_no_balance",
      "A conta da IA (DeepSeek) está sem saldo. Avise o administrador para colocar crédito.",
      false,
      status,
    );
  }
  if (status === 422) {
    return new ProviderError("provider_bad_request", "O serviço de IA recusou o pedido.", false, status);
  }
  return errorForStatus(status);
}

export type DeepSeekProviderOptions = {
  apiKey: string;
  model?: string;
  maxTokens?: number;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export function createDeepSeekProvider(options: DeepSeekProviderOptions): LlmProvider {
  const model = options.model ?? DEFAULT_DEEPSEEK_MODEL;
  const baseUrl = (options.baseUrl ?? DEEPSEEK_BASE_URL).replace(/\/+$/, "");
  return {
    id: "deepseek",
    model,
    isTest: false,
    async generateAnalysis(input, opts) {
      const doFetch = options.fetchImpl ?? globalThis.fetch;
      const timeout = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      const signal = opts?.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
      const body = buildDeepSeekRequestBody(input, { model, maxTokens: options.maxTokens });

      let res: Response;
      try {
        res = await doFetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal,
        });
      } catch (err) {
        if (opts?.signal?.aborted) throw err;
        if (timeout.aborted) {
          throw new ProviderError("provider_timeout", "O serviço de IA demorou demais para responder.", true);
        }
        throw new ProviderError("provider_network", "Não foi possível falar com o serviço de IA.", true);
      }

      if (!res.ok) throw deepSeekError(res.status);

      let json: ChatBody;
      try {
        json = (await res.json()) as ChatBody;
      } catch {
        throw new ProviderError("provider_invalid_response", "O serviço de IA devolveu uma resposta inválida.", true);
      }
      return { ...parseDeepSeekResponse(json), requestId: res.headers.get("x-request-id") ?? json.id ?? null };
    },
  };
}
