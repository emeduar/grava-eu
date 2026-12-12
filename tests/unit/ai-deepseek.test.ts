// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "@/lib/providers/errors";
import {
  buildDeepSeekRequestBody,
  createDeepSeekProvider,
  DEFAULT_DEEPSEEK_MODEL,
  parseDeepSeekResponse,
} from "@/lib/ai/deepseek";
import { buildFixtureAnalysis } from "@/lib/ai/fixture";
import type { AnalysisInput } from "@/lib/ai/schema";

const INPUT: AnalysisInput = {
  meetingTitle: "Proposta comercial",
  meetingStartedAt: "2026-12-09T13:00:00Z",
  timeZone: "America/Sao_Paulo",
  durationSeconds: 600,
  template: "comercial",
  speakers: [{ id: "v1", name: "Ana Souza", isIdentified: true }],
  segments: [{ id: "s1", start: 0, end: 5, speakerId: "v1", text: "Eu vou enviar o contrato até sexta-feira." }],
  userNotes: [],
};

const ANALYSIS = buildFixtureAnalysis(INPUT);

function chat(content: string | null, finish = "stop") {
  return {
    id: "chatcmpl-1",
    choices: [{ finish_reason: finish, message: { role: "assistant", content } }],
    usage: { prompt_tokens: 900, completion_tokens: 400 },
  };
}

function mockFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );
}

function expectProviderError(fn: () => unknown, code: string, retryable: boolean) {
  try {
    fn();
    throw new Error("deveria falhar");
  } catch (e) {
    expect(e).toBeInstanceOf(ProviderError);
    expect((e as ProviderError).code).toBe(code);
    expect((e as ProviderError).retryable).toBe(retryable);
  }
}

describe("buildDeepSeekRequestBody", () => {
  it("usa modo JSON, menciona json e leva o schema no prompt", () => {
    const body = buildDeepSeekRequestBody(INPUT, { model: DEFAULT_DEEPSEEK_MODEL });
    expect(body.model).toBe("deepseek-flash");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.stream).toBe(false);
    const messages = body.messages as { role: string; content: string }[];
    expect(messages.map((m) => m.role)).toEqual(["system", "user"]);
    expect(messages[0].content.toLowerCase()).toContain("json");
    expect(messages[0].content).toContain('"properties"');
    expect(messages[1].content).toContain("contrato");
  });
});

describe("parseDeepSeekResponse", () => {
  it("devolve a análise validada e o consumo", () => {
    const r = parseDeepSeekResponse(chat(JSON.stringify(ANALYSIS)));
    expect(r.analysis).toEqual(ANALYSIS);
    expect(r.usage).toEqual({ inputTokens: 900, outputTokens: 400 });
  });

  it("conteúdo só com espaços → falha temporária", () => {
    expectProviderError(() => parseDeepSeekResponse(chat("   ")), "provider_invalid_response", true);
  });

  it("JSON fora do formato → falha temporária", () => {
    expectProviderError(() => parseDeepSeekResponse(chat('{"resumo":1}')), "provider_invalid_response", true);
    expectProviderError(() => parseDeepSeekResponse(chat("{quebrado")), "provider_invalid_response", true);
  });

  it("resposta cortada por tamanho → não tenta de novo", () => {
    expectProviderError(() => parseDeepSeekResponse(chat("{", "length")), "provider_incomplete", false);
  });

  it("filtro de conteúdo → não tenta de novo", () => {
    expectProviderError(() => parseDeepSeekResponse(chat(null, "content_filter")), "provider_content_filter", false);
  });
});

describe("createDeepSeekProvider", () => {
  it("chama /chat/completions com a chave e devolve a análise", async () => {
    const fetchImpl = mockFetch(200, chat(JSON.stringify(ANALYSIS)));
    const p = createDeepSeekProvider({ apiKey: "sk-ds", fetchImpl });
    expect(p.id).toBe("deepseek");
    const r = await p.generateAnalysis(INPUT);
    expect(r.analysis).toEqual(ANALYSIS);
    expect(r.requestId).toBe("chatcmpl-1");
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.deepseek.com/chat/completions");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer sk-ds");
  });

  it("402 (sem saldo) e 401 não tentam de novo; 429 e 503 tentam", async () => {
    const run = (status: number) =>
      createDeepSeekProvider({ apiKey: "k", fetchImpl: mockFetch(status, { error: {} }) }).generateAnalysis(INPUT);
    await expect(run(402)).rejects.toMatchObject({ code: "provider_no_balance", retryable: false });
    await expect(run(401)).rejects.toMatchObject({ code: "provider_auth", retryable: false });
    await expect(run(429)).rejects.toMatchObject({ retryable: true });
    await expect(run(503)).rejects.toMatchObject({ retryable: true });
  });
});
