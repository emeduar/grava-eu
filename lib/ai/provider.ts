import type { AnalysisInput, MeetingAnalysis } from "./schema";
import { createFixtureProvider } from "./fixture";
import { createOpenAiProvider, DEFAULT_OPENAI_MODEL, parseReasoningEffort } from "./openai";
import { createDeepSeekProvider, DEFAULT_DEEPSEEK_MODEL } from "./deepseek";

/**
 * Camada de abstração da IA (spec 11). O app só conhece esta interface;
 * trocar de provedor = criar outro arquivo que implemente LlmProvider.
 */

export type LlmProviderId = "deepseek" | "openai" | "fixture";

const REAL_PROVIDERS = ["deepseek", "openai"];

export type LlmUsage = { inputTokens: number; outputTokens: number };

export type LlmResult = {
  analysis: MeetingAnalysis;
  usage: LlmUsage | null;
  requestId: string | null;
};

export interface LlmProvider {
  id: LlmProviderId;
  model: string;
  /** true SOMENTE para o provedor de teste: o app mostra aviso de "dados de teste". */
  isTest: boolean;
  generateAnalysis(input: AnalysisInput, opts?: { signal?: AbortSignal }): Promise<LlmResult>;
}

export type AiEnv = Record<string, string | undefined>;

/**
 * Escolhe o provedor pelas variáveis de ambiente:
 * - `AI_PROVIDER=fixture` + `ALLOW_TEST_PROVIDERS=1` → provedor de teste (nunca em produção);
 * - `AI_PROVIDER=deepseek|openai` escolhe o provedor; sem ele, usa a DeepSeek se
 *   houver `DEEPSEEK_API_KEY`, senão a OpenAI se houver `OPENAI_API_KEY`;
 * - senão → null (a análise fica aguardando configuração).
 */
export function getLlmProvider(env: AiEnv = process.env): LlmProvider | null {
  const chosen = env.AI_PROVIDER?.trim().toLowerCase();
  if (chosen === "fixture") {
    return env.ALLOW_TEST_PROVIDERS === "1" ? createFixtureProvider() : null;
  }
  if (chosen && !REAL_PROVIDERS.includes(chosen)) return null;
  const deepseekKey = env.DEEPSEEK_API_KEY?.trim();
  if (chosen === "deepseek" || (!chosen && deepseekKey)) {
    if (!deepseekKey) return null;
    return createDeepSeekProvider({
      apiKey: deepseekKey,
      model: env.DEEPSEEK_MODEL?.trim() || DEFAULT_DEEPSEEK_MODEL,
      baseUrl: env.DEEPSEEK_BASE_URL?.trim() || undefined,
    });
  }
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  return createOpenAiProvider({
    apiKey,
    model: env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL,
    reasoningEffort: parseReasoningEffort(env.OPENAI_REASONING_EFFORT),
    baseUrl: env.OPENAI_BASE_URL?.trim() || undefined,
  });
}

export type AiConfigStatus = {
  configured: boolean;
  provider: LlmProviderId | null;
  model: string | null;
  isTest: boolean;
  /** Variáveis que faltam para ligar a IA real. */
  missing: string[];
  /** Mensagem em português simples para a tela de status/admin. */
  message: string;
};

export function aiConfigStatus(env: AiEnv = process.env): AiConfigStatus {
  const chosen = env.AI_PROVIDER?.trim().toLowerCase();
  if (chosen === "fixture" && env.ALLOW_TEST_PROVIDERS !== "1") {
    return {
      configured: false,
      provider: null,
      model: null,
      isTest: false,
      missing: ["ALLOW_TEST_PROVIDERS"],
      message: "AI_PROVIDER=fixture só funciona com ALLOW_TEST_PROVIDERS=1 (nunca em produção).",
    };
  }
  if (chosen && !REAL_PROVIDERS.includes(chosen) && chosen !== "fixture") {
    return {
      configured: false,
      provider: null,
      model: null,
      isTest: false,
      missing: [],
      message: `Provedor de IA desconhecido: "${chosen}". Use "deepseek" ou "openai".`,
    };
  }
  const provider = getLlmProvider(env);
  if (!provider) {
    return {
      configured: false,
      provider: null,
      model: null,
      isTest: false,
      missing: [chosen === "openai" ? "OPENAI_API_KEY" : "DEEPSEEK_API_KEY"],
      message: `Falta ${chosen === "openai" ? "OPENAI_API_KEY" : "DEEPSEEK_API_KEY"}: resumos, atas e tarefas ficam aguardando a configuração da IA.`,
    };
  }
  return {
    configured: true,
    provider: provider.id,
    model: provider.model,
    isTest: provider.isTest,
    missing: [],
    message: provider.isTest
      ? "IA de TESTE ativa: os documentos gerados não são reais."
      : `IA configurada: ${provider.id} (${provider.model}).`,
  };
}
