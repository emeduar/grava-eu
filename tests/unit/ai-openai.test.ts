// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "@/lib/providers/errors";
import {
  buildOpenAiJsonSchema,
  buildOpenAiRequestBody,
  createOpenAiProvider,
  DEFAULT_OPENAI_MODEL,
  parseOpenAiResponse,
  parseReasoningEffort,
} from "@/lib/ai/openai";
import { buildFixtureAnalysis } from "@/lib/ai/fixture";
import { meetingAnalysisSchema, type AnalysisInput } from "@/lib/ai/schema";

const INPUT: AnalysisInput = {
  meetingTitle: "Proposta comercial",
  meetingStartedAt: "2026-12-09T13:00:00Z",
  timeZone: "America/Sao_Paulo",
  durationSeconds: 600,
  template: "comercial",
  speakers: [
    { id: "v1", name: "Ana Souza", isIdentified: true },
    { id: "v2", name: "", isIdentified: false },
  ],
  segments: [
    { id: "s1", start: 0, end: 5, speakerId: "v1", text: "Fica decidido: vamos revisar a proposta." },
    {
      id: "s2",
      start: 5,
      end: 10,
      speakerId: "v2",
      text: "Eu vou enviar o contrato até sexta-feira. O valor é R$ 12 mil.",
    },
  ],
  userNotes: [{ offsetSeconds: 3, body: "Cliente pediu desconto." }],
};

const ANALYSIS = buildFixtureAnalysis(INPUT);

function okBody(text: string = JSON.stringify(ANALYSIS)) {
  return {
    id: "resp_123",
    status: "completed",
    output: [
      { type: "reasoning", content: [] },
      { type: "message", content: [{ type: "output_text", text }] },
    ],
    usage: { input_tokens: 1200, output_tokens: 800 },
  };
}

function mockFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  return vi.fn<typeof fetch>(
    async () =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } }),
  );
}

type Node = Record<string, unknown>;

/** Percorre o schema e confere as regras do modo strict da OpenAI. */
function checkStrict(node: unknown, path: string, problems: string[]) {
  if (Array.isArray(node)) {
    node.forEach((n, i) => checkStrict(n, `${path}[${i}]`, problems));
    return;
  }
  if (!node || typeof node !== "object") return;
  const n = node as Node;
  if (n.type === "object" || n.properties) {
    const keys = Object.keys((n.properties as Node) ?? {}).sort();
    if (n.additionalProperties !== false) problems.push(`${path}: additionalProperties != false`);
    const required = [...((n.required as string[]) ?? [])].sort();
    if (JSON.stringify(required) !== JSON.stringify(keys)) problems.push(`${path}: required != properties`);
  }
  for (const bad of ["pattern", "format", "minLength", "maxLength", "$schema", "default"]) {
    if (bad in n) problems.push(`${path}: palavra-chave "${bad}" não suportada`);
  }
  for (const [k, v] of Object.entries(n)) {
    if (k === "enum" || k === "required" || k === "description") continue;
    if (k === "properties" || k === "$defs") {
      for (const [pk, pv] of Object.entries(v as Node)) checkStrict(pv, `${path}.${pk}`, problems);
    } else checkStrict(v, `${path}.${k}`, problems);
  }
}

describe("JSON Schema para Structured Outputs (strict)", () => {
  const schema = buildOpenAiJsonSchema();

  it("todo objeto tem additionalProperties:false e required com todas as chaves", () => {
    const problems: string[] = [];
    checkStrict(schema, "$", problems);
    expect(problems).toEqual([]);
    expect(schema.type).toBe("object");
  });

  it("campos opcionais viram anulável (null), não ausentes", () => {
    const props = schema.properties as Node;
    const tarefas = props.tarefas as Node;
    const taskProps = (tarefas.items as Node).properties as Node;
    const responsavel = taskProps.responsavel as Node;
    const types = JSON.stringify(responsavel);
    expect(types).toContain("null");
    expect((taskProps.prioridade as Node) ? JSON.stringify(taskProps.prioridade) : "").toContain("urgente");
  });

  it("cobre todas as chaves do schema Zod", () => {
    expect(Object.keys(schema.properties as Node).sort()).toEqual(Object.keys(meetingAnalysisSchema.shape).sort());
  });
});

describe("corpo do pedido", () => {
  it("usa store:false, json_schema strict e o prompt com as regras", () => {
    const body = buildOpenAiRequestBody(INPUT, { model: DEFAULT_OPENAI_MODEL });
    expect(body.store).toBe(false);
    expect(body.model).toBe(DEFAULT_OPENAI_MODEL);
    const format = (body.text as Node).format as Node;
    expect(format.type).toBe("json_schema");
    expect(format.strict).toBe(true);
    expect(body.instructions).toMatch(/NÃO INVENTE/);
    const user = JSON.stringify(body.input);
    expect(user).toContain("[s2 00:00:05 v2 Participante 1]");
    expect(user).toContain("Cliente pediu desconto.");
    expect(user).toContain("quarta-feira, 09/12/2026");
    expect(body.reasoning).toEqual({ effort: "low" });
  });

  it("modelos sem raciocínio não recebem reasoning", () => {
    const body = buildOpenAiRequestBody(INPUT, { model: "gpt-4.1-mini", reasoningEffort: "high" });
    expect(body.reasoning).toBeUndefined();
  });

  it("parseReasoningEffort aceita só valores conhecidos", () => {
    expect(parseReasoningEffort(" Medium ")).toBe("medium");
    expect(parseReasoningEffort("turbo")).toBeUndefined();
    expect(parseReasoningEffort(undefined)).toBeUndefined();
  });
});

describe("provedor OpenAI (fetch simulado)", () => {
  it("envia o pedido e devolve análise validada, uso e request id", async () => {
    const fetchImpl = mockFetch(200, okBody(), { "x-request-id": "req_abc" });
    const provider = createOpenAiProvider({ apiKey: "sk-test", fetchImpl });
    expect(provider.isTest).toBe(false);
    const result = await provider.generateAnalysis(INPUT);
    expect(result.analysis).toEqual(ANALYSIS);
    expect(result.usage).toEqual({ inputTokens: 1200, outputTokens: 800 });
    expect(result.requestId).toBe("req_abc");

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect((init!.headers as Record<string, string>).Authorization).toBe("Bearer sk-test");
    const sent = JSON.parse(init!.body as string);
    expect(sent.store).toBe(false);
    expect(sent.text.format.strict).toBe(true);
  });

  it("sem x-request-id usa o id da resposta", async () => {
    const provider = createOpenAiProvider({ apiKey: "k", fetchImpl: mockFetch(200, okBody()) });
    expect((await provider.generateAnalysis(INPUT)).requestId).toBe("resp_123");
  });

  it.each([
    [401, "provider_auth", false],
    [403, "provider_auth", false],
    [404, "provider_model", false],
    [400, "provider_bad_request", false],
    [429, "provider_rate_limit", true],
    [500, "provider_unavailable", true],
    [503, "provider_unavailable", true],
  ])("HTTP %i → %s (retryable=%s)", async (status, code, retryable) => {
    const provider = createOpenAiProvider({ apiKey: "k", fetchImpl: mockFetch(status, { error: { message: "x" } }) });
    const err = await provider.generateAnalysis(INPUT).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.code).toBe(code);
    expect(err.retryable).toBe(retryable);
    expect(err.status).toBe(status);
    expect(err.userMessage).toMatch(/\S/);
  });

  it("falha de rede vira provider_network", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    const err = await createOpenAiProvider({ apiKey: "k", fetchImpl })
      .generateAnalysis(INPUT)
      .catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.code).toBe("provider_network");
    expect(err.retryable).toBe(true);
  });

  it("cancelamento de quem chamou é repassado sem conversão", async () => {
    const ctrl = new AbortController();
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      ctrl.abort();
      throw new DOMException("aborted", "AbortError");
    });
    const err = await createOpenAiProvider({ apiKey: "k", fetchImpl })
      .generateAnalysis(INPUT, { signal: ctrl.signal })
      .catch((e) => e);
    expect(err).not.toBeInstanceOf(ProviderError);
  });
});

describe("leitura da resposta", () => {
  it("recusa do modelo", () => {
    const body = {
      status: "completed",
      output: [{ type: "message", content: [{ type: "refusal", refusal: "Não posso." }] }],
    };
    expect(() => parseOpenAiResponse(body)).toThrow(
      expect.objectContaining({ code: "provider_refusal", retryable: false }),
    );
  });

  it("resposta incompleta e filtro de conteúdo", () => {
    expect(() =>
      parseOpenAiResponse({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }),
    ).toThrow(expect.objectContaining({ code: "provider_incomplete" }));
    expect(() =>
      parseOpenAiResponse({ status: "incomplete", incomplete_details: { reason: "content_filter" } }),
    ).toThrow(expect.objectContaining({ code: "provider_content_filter" }));
  });

  it("status failed é tentado de novo", () => {
    expect(() => parseOpenAiResponse({ status: "failed" })).toThrow(
      expect.objectContaining({ code: "provider_failed", retryable: true }),
    );
  });

  it("JSON inválido, vazio ou fora do formato", () => {
    expect(() => parseOpenAiResponse(okBody("{nao é json"))).toThrow(
      expect.objectContaining({ code: "provider_invalid_response" }),
    );
    expect(() => parseOpenAiResponse(okBody(""))).toThrow(
      expect.objectContaining({ code: "provider_invalid_response" }),
    );
    expect(() => parseOpenAiResponse(okBody(JSON.stringify({ titulo: "x" })))).toThrow(
      expect.objectContaining({ code: "provider_invalid_response" }),
    );
  });
});
