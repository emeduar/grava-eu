// @vitest-environment node
import { describe, expect, it } from "vitest";
import { aiConfigStatus, getLlmProvider } from "@/lib/ai/provider";
import { DEFAULT_OPENAI_MODEL } from "@/lib/ai/openai";
import { DEFAULT_DEEPSEEK_MODEL } from "@/lib/ai/deepseek";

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

  it("DEEPSEEK_API_KEY → DeepSeek (preferida quando há as duas chaves)", () => {
    expect(getLlmProvider({ DEEPSEEK_API_KEY: "sk-ds" })?.id).toBe("deepseek");
    expect(getLlmProvider({ DEEPSEEK_API_KEY: "sk-ds" })?.model).toBe(DEFAULT_DEEPSEEK_MODEL);
    expect(getLlmProvider({ DEEPSEEK_API_KEY: "sk-ds", OPENAI_API_KEY: "sk-x" })?.id).toBe("deepseek");
    expect(getLlmProvider({ DEEPSEEK_API_KEY: "sk-ds", DEEPSEEK_MODEL: "deepseek-v4-pro" })?.model).toBe("deepseek-v4-pro");
  });

  it("AI_PROVIDER força o provedor", () => {
    expect(getLlmProvider({ AI_PROVIDER: "openai", DEEPSEEK_API_KEY: "sk-ds", OPENAI_API_KEY: "sk-x" })?.id).toBe("openai");
    expect(getLlmProvider({ AI_PROVIDER: "deepseek", OPENAI_API_KEY: "sk-x" })).toBeNull();
  });

  it("provedor desconhecido → null", () => {
    expect(getLlmProvider({ AI_PROVIDER: "outro", OPENAI_API_KEY: "sk-x" })).toBeNull();
  });
});

describe("aiConfigStatus", () => {
  it("sem chave pede DEEPSEEK_API_KEY (provedor padrão)", () => {
    const s = aiConfigStatus({});
    expect(s.configured).toBe(false);
    expect(s.missing).toEqual(["DEEPSEEK_API_KEY"]);
    expect(s.message).toMatch(/Falta DEEPSEEK_API_KEY/);
  });

  it("AI_PROVIDER=openai sem chave pede OPENAI_API_KEY", () => {
    expect(aiConfigStatus({ AI_PROVIDER: "openai" }).missing).toEqual(["OPENAI_API_KEY"]);
  });

  it("configurado com DeepSeek", () => {
    const s = aiConfigStatus({ DEEPSEEK_API_KEY: "sk-ds" });
    expect(s).toMatchObject({ configured: true, provider: "deepseek", model: DEFAULT_DEEPSEEK_MODEL, missing: [] });
    expect(s.message).not.toContain("sk-ds");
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
