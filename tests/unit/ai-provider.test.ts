// @vitest-environment node
import { describe, expect, it } from "vitest";
import { aiConfigStatus, getLlmProvider } from "@/lib/ai/provider";
import { DEFAULT_OPENAI_MODEL } from "@/lib/ai/openai";

describe("getLlmProvider", () => {
  it("sem chave → null (IA aguardando configuração)", () => {
    expect(getLlmProvider({})).toBeNull();
    expect(getLlmProvider({ OPENAI_API_KEY: "   " })).toBeNull();
  });

  it("OPENAI_API_KEY → OpenAI com modelo padrão", () => {
    const p = getLlmProvider({ OPENAI_API_KEY: "sk-x" });
    expect(p?.id).toBe("openai");
    expect(p?.model).toBe(DEFAULT_OPENAI_MODEL);
    expect(p?.isTest).toBe(false);
  });

  it("OPENAI_MODEL troca o modelo", () => {
    expect(getLlmProvider({ OPENAI_API_KEY: "sk-x", OPENAI_MODEL: "gpt-6.2-sol" })?.model).toBe("gpt-6.2-sol");
    expect(getLlmProvider({ OPENAI_API_KEY: "sk-x", AI_PROVIDER: "openai" })?.id).toBe("openai");
  });

  it("fixture só com ALLOW_TEST_PROVIDERS=1", () => {
    expect(getLlmProvider({ AI_PROVIDER: "fixture" })).toBeNull();
    expect(getLlmProvider({ AI_PROVIDER: "fixture", ALLOW_TEST_PROVIDERS: "true" })).toBeNull();
    // Mesmo com chave real, pedir fixture sem liberação não cai silenciosamente em outro provedor.
    expect(getLlmProvider({ AI_PROVIDER: "fixture", OPENAI_API_KEY: "sk-x" })).toBeNull();
    const p = getLlmProvider({ AI_PROVIDER: "fixture", ALLOW_TEST_PROVIDERS: "1" });
    expect(p?.id).toBe("fixture");
    expect(p?.isTest).toBe(true);
  });

  it("ALLOW_TEST_PROVIDERS sozinho não ativa o fixture", () => {
    expect(getLlmProvider({ ALLOW_TEST_PROVIDERS: "1" })).toBeNull();
    expect(getLlmProvider({ ALLOW_TEST_PROVIDERS: "1", OPENAI_API_KEY: "sk-x" })?.id).toBe("openai");
  });

  it("provedor desconhecido → null", () => {
    expect(getLlmProvider({ AI_PROVIDER: "outro", OPENAI_API_KEY: "sk-x" })).toBeNull();
  });
});

describe("aiConfigStatus", () => {
  it("falta OPENAI_API_KEY", () => {
    const s = aiConfigStatus({});
    expect(s.configured).toBe(false);
    expect(s.missing).toEqual(["OPENAI_API_KEY"]);
    expect(s.message).toMatch(/Falta OPENAI_API_KEY/);
  });

  it("configurado com OpenAI", () => {
    const s = aiConfigStatus({ OPENAI_API_KEY: "sk-x", OPENAI_MODEL: "gpt-6.2-sol" });
    expect(s).toMatchObject({ configured: true, provider: "openai", model: "gpt-6.2-sol", isTest: false, missing: [] });
    expect(s.message).not.toContain("sk-x");
  });

  it("fixture sem liberação explica o motivo", () => {
    const s = aiConfigStatus({ AI_PROVIDER: "fixture" });
    expect(s.configured).toBe(false);
    expect(s.missing).toEqual(["ALLOW_TEST_PROVIDERS"]);
  });

  it("fixture liberado avisa que é teste", () => {
    const s = aiConfigStatus({ AI_PROVIDER: "fixture", ALLOW_TEST_PROVIDERS: "1" });
    expect(s).toMatchObject({ configured: true, provider: "fixture", isTest: true });
    expect(s.message).toMatch(/TESTE/);
  });

  it("provedor desconhecido", () => {
    expect(aiConfigStatus({ AI_PROVIDER: "gemini" }).message).toMatch(/desconhecido/);
  });
});
