import { z } from "zod";
import { ProviderError } from "@/lib/providers/errors";
import { meetingAnalysisSchema, type AnalysisInput } from "./schema";
import { buildAnalysisMessages } from "./prompt";
import { buildIdeasMessages, ideasAnalysisSchema } from "./ideas";
import type { LlmProvider, LlmResult } from "./provider";

/**
 * Provedor OpenAI via Responses API (POST /v1/responses) com Structured
 * Outputs (`text.format` = json_schema, strict). Usa fetch puro, sem SDK.
 * `store: false`: a OpenAI não guarda a resposta para consulta posterior.
 * Escolha do modelo e preços: docs/AI.md.
 */

export const DEFAULT_OPENAI_MODEL = "gpt-6.1-terra";
export const OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MAX_OUTPUT_TOKENS = 32_000;
const DEFAULT_TIMEOUT_MS = 5 * 60_000;
const SCHEMA_NAME = "meeting_analysis";

export const REASONING_EFFORTS = ["none", "low", "medium", "high", "xhigh", "max"] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

export function parseReasoningEffort(value: string | undefined): ReasoningEffort | undefined {
  const v = value?.trim().toLowerCase();
  return (REASONING_EFFORTS as readonly string[]).includes(v ?? "") ? (v as ReasoningEffort) : undefined;
}

/** Modelos de raciocínio aceitam `reasoning.effort`; os antigos (gpt-4o/4.1) não. */
function supportsReasoning(model: string): boolean {
  return /^(gpt-([5-9]|\d{2})|o\d)/.test(model);
}

type JsonSchema = Record<string, unknown>;

/** Palavras-chave aceitas no modo strict; o resto (pattern, format, $schema...) é removido. */
const ALLOWED_KEYWORDS = new Set([
  "type",
  "properties",
  "required",
  "additionalProperties",
  "items",
  "enum",
  "const",
  "anyOf",
  "description",
  "$defs",
  "$ref",
]);

function toStrict(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toStrict);
  if (!node || typeof node !== "object") return node;
  const out: JsonSchema = {};
  for (const [key, value] of Object.entries(node as JsonSchema)) {
    if (!ALLOWED_KEYWORDS.has(key)) continue;
    if (key === "properties" || key === "$defs") {
      out[key] = Object.fromEntries(Object.entries(value as JsonSchema).map(([k, v]) => [k, toStrict(v)]));
    } else if (key === "description" || key === "enum" || key === "const" || key === "required") {
      out[key] = value;
    } else {
      out[key] = toStrict(value);
    }
  }
  if (out.type === "object" || out.properties) {
    const props = (out.properties ?? {}) as JsonSchema;
    out.properties = props;
    out.required = Object.keys(props);
    out.additionalProperties = false;
  }
  return out;
}

/** JSON Schema da análise, pronto para o modo strict da OpenAI. */
export function buildOpenAiJsonSchema(schema: z.ZodType = meetingAnalysisSchema): JsonSchema {
  const raw = z.toJSONSchema(schema, {
    target: "draft-2020-12",
    io: "output",
    unrepresentable: "throw",
  });
  return toStrict(raw) as JsonSchema;
}

export type AnalysisKind = "meeting" | "ideas";

const KINDS = {
  meeting: { name: SCHEMA_NAME, schema: meetingAnalysisSchema as z.ZodType, messages: buildAnalysisMessages },
  ideas: { name: "ideas_analysis", schema: ideasAnalysisSchema as z.ZodType, messages: buildIdeasMessages },
} as const;

export function buildOpenAiRequestBody(
  input: AnalysisInput,
  opts: { model: string; reasoningEffort?: ReasoningEffort; maxOutputTokens?: number; kind?: AnalysisKind },
): Record<string, unknown> {
  const kind = KINDS[opts.kind ?? "meeting"];
  const { system, user } = kind.messages(input);
  const effort = opts.reasoningEffort ?? (supportsReasoning(opts.model) ? "low" : undefined);
  return {
    model: opts.model,
    store: false,
    instructions: system,
    input: [{ role: "user", content: user }],
    text: {
      format: { type: "json_schema", name: kind.name, strict: true, schema: buildOpenAiJsonSchema(kind.schema) },
    },
    ...(effort && supportsReasoning(opts.model) ? { reasoning: { effort } } : {}),
    max_output_tokens: opts.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
  };
}

type ResponsesContent = { type?: string; text?: string; refusal?: string };
type ResponsesBody = {
  id?: string;
  status?: string;
  error?: { code?: string; message?: string } | null;
  incomplete_details?: { reason?: string } | null;
  output?: { type?: string; content?: ResponsesContent[] }[];
  usage?: { input_tokens?: number; output_tokens?: number } | null;
};

/** Lê a resposta da Responses API e devolve o JSON da análise já validado. */
export function parseOpenAiResponse(body: ResponsesBody): Omit<LlmResult, "requestId"> {
  const { data, usage } = parseStructured(body, meetingAnalysisSchema);
  return { analysis: data, usage };
}

function parseStructured<T>(body: ResponsesBody, schema: z.ZodType<T>): { data: T; usage: LlmResult["usage"] } {
  if (body.status === "failed") {
    throw new ProviderError(
      "provider_failed",
      "O serviço de IA falhou ao gerar a análise. Vamos tentar de novo.",
      true,
    );
  }
  if (body.status === "incomplete") {
    const reason = body.incomplete_details?.reason ?? "desconhecido";
    if (reason === "content_filter") {
      throw new ProviderError(
        "provider_content_filter",
        "O serviço de IA bloqueou o conteúdo desta conversa e não gerou a análise.",
        false,
      );
    }
    throw new ProviderError(
      "provider_incomplete",
      "A conversa é longa demais para gerar a análise completa de uma vez.",
      false,
    );
  }
  const contents = (body.output ?? []).filter((o) => o.type === "message").flatMap((o) => o.content ?? []);
  const refusal = contents.find((c) => c.type === "refusal");
  if (refusal) {
    throw new ProviderError("provider_refusal", "O serviço de IA se recusou a analisar esta conversa.", false);
  }
  const text = contents
    .filter((c) => c.type === "output_text")
    .map((c) => c.text ?? "")
    .join("");
  if (!text) {
    throw new ProviderError("provider_invalid_response", "O serviço de IA devolveu uma resposta vazia.", true);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProviderError("provider_invalid_response", "O serviço de IA devolveu uma resposta inválida.", true);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ProviderError(
      "provider_invalid_response",
      "O serviço de IA devolveu uma resposta fora do formato.",
      true,
    );
  }
  const usage = body.usage
    ? { inputTokens: body.usage.input_tokens ?? 0, outputTokens: body.usage.output_tokens ?? 0 }
    : null;
  return { data: parsed.data, usage };
}

function errorForStatus(status: number): ProviderError {
  if (status === 401 || status === 403) {
    return new ProviderError(
      "provider_auth",
      "A chave do serviço de IA é inválida ou não tem permissão. Avise o administrador.",
      false,
      status,
    );
  }
  if (status === 429) {
    return new ProviderError(
      "provider_rate_limit",
      "O serviço de IA está com muitos pedidos agora. Vamos tentar de novo em instantes.",
      true,
      status,
    );
  }
  if (status >= 500 || status === 408 || status === 409) {
    return new ProviderError(
      "provider_unavailable",
      "O serviço de IA está fora do ar. Vamos tentar de novo.",
      true,
      status,
    );
  }
  if (status === 404) {
    return new ProviderError(
      "provider_model",
      "O modelo de IA configurado não existe ou não está disponível.",
      false,
      status,
    );
  }
  return new ProviderError("provider_bad_request", "O serviço de IA recusou o pedido.", false, status);
}

export type OpenAiProviderOptions = {
  apiKey: string;
  model?: string;
  reasoningEffort?: ReasoningEffort;
  maxOutputTokens?: number;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export function createOpenAiProvider(options: OpenAiProviderOptions): LlmProvider {
  const model = options.model ?? DEFAULT_OPENAI_MODEL;
  const baseUrl = (options.baseUrl ?? OPENAI_BASE_URL).replace(/\/+$/, "");
  async function call<T>(input: AnalysisInput, kind: AnalysisKind, signalIn: AbortSignal | undefined) {
    const doFetch = options.fetchImpl ?? globalThis.fetch;
    const timeout = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const signal = signalIn ? AbortSignal.any([signalIn, timeout]) : timeout;
    const body = buildOpenAiRequestBody(input, {
      model,
      reasoningEffort: options.reasoningEffort,
      maxOutputTokens: options.maxOutputTokens,
      kind,
    });

    let res: Response;
    try {
      res = await doFetch(`${baseUrl}/responses`, {
        method: "POST",
        headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      // Cancelamento pedido por quem chamou: repassa sem converter.
      if (signalIn?.aborted) throw err;
      if (timeout.aborted) {
        throw new ProviderError("provider_timeout", "O serviço de IA demorou demais para responder.", true);
      }
      throw new ProviderError("provider_network", "Não foi possível falar com o serviço de IA.", true);
    }

    const requestId = res.headers.get("x-request-id");
    if (!res.ok) throw errorForStatus(res.status);

    let json: ResponsesBody;
    try {
      json = (await res.json()) as ResponsesBody;
    } catch {
      throw new ProviderError("provider_invalid_response", "O serviço de IA devolveu uma resposta inválida.", true);
    }
    const { data, usage } = parseStructured(json, KINDS[kind].schema as z.ZodType<T>);
    return { data, usage, requestId: requestId ?? json.id ?? null };
  }
  return {
    id: "openai",
    model,
    isTest: false,
    async generateAnalysis(input, opts) {
      const r = await call<LlmResult["analysis"]>(input, "meeting", opts?.signal);
      return { analysis: r.data, usage: r.usage, requestId: r.requestId };
    },
    async generateIdeas(input, opts) {
      const r = await call<z.infer<typeof ideasAnalysisSchema>>(input, "ideas", opts?.signal);
      return { analysis: r.data, usage: r.usage, requestId: r.requestId };
    },
  };
}
