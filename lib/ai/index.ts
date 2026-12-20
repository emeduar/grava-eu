import { sanitizeAnalysis } from "./sanitize";
import type { LlmProvider, LlmProviderId, LlmUsage } from "./provider";
import type { AnalysisInput, MeetingAnalysis } from "./schema";
import { sanitizeIdeas, type IdeasAnalysis } from "./ideas";

/**
 * Ponto de entrada da camada de IA (spec 11). O worker chama
 * `getLlmProvider()` e depois `analyzeMeeting()`; o resultado já passou pela
 * conferência determinística de "não inventar" (sanitize.ts).
 */

export * from "./schema";
export * from "./ideas";
export { getLlmProvider, aiConfigStatus } from "./provider";
export type {
  LlmProvider,
  LlmProviderId,
  LlmUsage,
  LlmResult,
  LlmIdeasResult,
  AiEnv,
  AiConfigStatus,
} from "./provider";
export { createOpenAiProvider, DEFAULT_OPENAI_MODEL, buildOpenAiJsonSchema, buildOpenAiRequestBody } from "./openai";
export type { OpenAiProviderOptions, ReasoningEffort } from "./openai";
export { createFixtureProvider, buildFixtureAnalysis, buildFixtureIdeas, FIXTURE_MODEL } from "./fixture";
export { buildAnalysisMessages, speakerLabels } from "./prompt";
export { sanitizeAnalysis, normalizeText } from "./sanitize";
export { renderMinutesMarkdown, renderSummaryMarkdown, nextMinutesNumber, TEST_DOCUMENT_WARNING } from "./minutes";
export type { MinutesContext, MinutesParticipant, MinutesTask, SummaryContext } from "./minutes";

export type MeetingAnalysisResult = {
  analysis: MeetingAnalysis;
  /** Avisos da conferência (itens removidos/corrigidos), para log e revisão. */
  warnings: string[];
  model: string;
  provider: LlmProviderId;
  /** true quando veio do provedor de teste: mostrar aviso de "dados de teste". */
  isTest: boolean;
  usage: LlmUsage | null;
  requestId: string | null;
};

/** Gera a análise com o provedor e aplica a conferência (sanitizeAnalysis). */
export async function analyzeMeeting(
  provider: LlmProvider,
  input: AnalysisInput,
  opts?: { signal?: AbortSignal },
): Promise<MeetingAnalysisResult> {
  const result = await provider.generateAnalysis(input, opts);
  const { analysis, warnings } = sanitizeAnalysis(result.analysis, input);
  return {
    analysis,
    warnings,
    model: provider.model,
    provider: provider.id,
    isTest: provider.isTest,
    usage: result.usage,
    requestId: result.requestId,
  };
}

export type IdeasAnalysisResult = Omit<MeetingAnalysisResult, "analysis"> & { analysis: IdeasAnalysis };

/** Modo Ideias: gera a lista de ideias e aplica a conferência (sanitizeIdeas). */
export async function analyzeIdeas(
  provider: LlmProvider,
  input: AnalysisInput,
  opts?: { signal?: AbortSignal },
): Promise<IdeasAnalysisResult> {
  const result = await provider.generateIdeas(input, opts);
  const { analysis, warnings } = sanitizeIdeas(result.analysis, input);
  return {
    analysis,
    warnings,
    model: provider.model,
    provider: provider.id,
    isTest: provider.isTest,
    usage: result.usage,
    requestId: result.requestId,
  };
}
