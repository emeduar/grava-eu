/**
 * Ponto de entrada da transcrição: escolhe o provedor a partir das variáveis
 * de ambiente. O resto do app usa só `TranscriptionProvider`.
 *
 * Variáveis:
 * - TRANSCRIPTION_PROVIDER = "deepgram" | "assemblyai" | "fixture" (opcional);
 * - DEEPGRAM_API_KEY, DEEPGRAM_MODEL (padrão nova-3);
 * - ASSEMBLYAI_API_KEY, ASSEMBLYAI_MODEL (padrão assemblyai-stt-3-7);
 * - ALLOW_TEST_PROVIDERS=1 libera o provedor de teste "fixture".
 */
import { createAssemblyAIProvider } from "./assemblyai";
import { createDeepgramProvider } from "./deepgram";
import { createFixtureProvider } from "./fixture";
import type { TranscriptionProvider, TranscriptionProviderId } from "./types";

export type * from "./types";
export { createAssemblyAIProvider, assemblyaiUploadBytes } from "./assemblyai";
export { createDeepgramProvider, deepgramTranscribeBytes } from "./deepgram";
export { createFixtureProvider, FIXTURE_SCRIPT, FIXTURE_TEXT } from "./fixture";
export { normalizeSegments, countSpeakers } from "./normalize";

export type TranscriptionEnv = Record<string, string | undefined>;

const PROVIDER_IDS: TranscriptionProviderId[] = ["deepgram", "assemblyai", "fixture"];

function value(env: TranscriptionEnv, key: string): string | undefined {
  const v = env[key]?.trim();
  return v ? v : undefined;
}

function testProvidersAllowed(env: TranscriptionEnv): boolean {
  return value(env, "ALLOW_TEST_PROVIDERS") === "1";
}

/** Qual provedor seria usado (sem checar se a chave existe). null = nenhum. */
export function resolveTranscriptionProviderId(env: TranscriptionEnv = process.env): TranscriptionProviderId | null {
  const chosen = value(env, "TRANSCRIPTION_PROVIDER")?.toLowerCase();
  if (chosen) return (PROVIDER_IDS as string[]).includes(chosen) ? (chosen as TranscriptionProviderId) : null;
  if (value(env, "DEEPGRAM_API_KEY")) return "deepgram";
  if (value(env, "ASSEMBLYAI_API_KEY")) return "assemblyai";
  return null;
}

/**
 * Devolve o provedor configurado ou null quando falta configuração.
 * O "fixture" só é devolvido com ALLOW_TEST_PROVIDERS=1, para nunca rodar
 * em produção por engano.
 */
export function getTranscriptionProvider(env: TranscriptionEnv = process.env): TranscriptionProvider | null {
  const id = resolveTranscriptionProviderId(env);
  switch (id) {
    case "deepgram": {
      const apiKey = value(env, "DEEPGRAM_API_KEY");
      return apiKey ? createDeepgramProvider({ apiKey, model: value(env, "DEEPGRAM_MODEL") }) : null;
    }
    case "assemblyai": {
      const apiKey = value(env, "ASSEMBLYAI_API_KEY");
      return apiKey ? createAssemblyAIProvider({ apiKey, model: value(env, "ASSEMBLYAI_MODEL") }) : null;
    }
    case "fixture":
      return testProvidersAllowed(env) ? createFixtureProvider() : null;
    default:
      return null;
  }
}

export type TranscriptionConfigStatus = {
  /** Provedor que será usado (null = transcrição desligada). */
  provider: TranscriptionProviderId | null;
  ready: boolean;
  isTest: boolean;
  /** Nomes das variáveis de ambiente que faltam. */
  missing: string[];
  /** Explicações em português para a interface e a documentação. */
  messages: string[];
};

/** Diz o que falta configurar para a transcrição funcionar. */
export function transcriptionConfigStatus(env: TranscriptionEnv = process.env): TranscriptionConfigStatus {
  const chosen = value(env, "TRANSCRIPTION_PROVIDER")?.toLowerCase();
  const messages: string[] = [];
  const missing: string[] = [];

  if (chosen && !(PROVIDER_IDS as string[]).includes(chosen)) {
    return {
      provider: null,
      ready: false,
      isTest: false,
      missing: [],
      messages: [
        `TRANSCRIPTION_PROVIDER="${chosen}" não é reconhecido. Use "deepgram", "assemblyai" ou "fixture".`,
      ],
    };
  }

  const id = resolveTranscriptionProviderId(env);
  if (id === "deepgram" && !value(env, "DEEPGRAM_API_KEY")) {
    missing.push("DEEPGRAM_API_KEY");
    messages.push("Falta a chave do Deepgram (DEEPGRAM_API_KEY).");
  } else if (id === "assemblyai" && !value(env, "ASSEMBLYAI_API_KEY")) {
    missing.push("ASSEMBLYAI_API_KEY");
    messages.push("Falta a chave da AssemblyAI (ASSEMBLYAI_API_KEY).");
  } else if (id === "fixture" && !testProvidersAllowed(env)) {
    missing.push("ALLOW_TEST_PROVIDERS");
    messages.push(
      "O provedor de teste (fixture) só funciona com ALLOW_TEST_PROVIDERS=1 e nunca deve ser usado em produção.",
    );
  } else if (id === null) {
    missing.push("DEEPGRAM_API_KEY", "ASSEMBLYAI_API_KEY");
    messages.push(
      "Nenhum serviço de transcrição configurado. Informe DEEPGRAM_API_KEY ou ASSEMBLYAI_API_KEY.",
    );
  }

  const ready = missing.length === 0 && id !== null;
  if (ready && id === "fixture") {
    messages.push("Atenção: usando o provedor de TESTE. As transcrições são fictícias.");
  }
  return { provider: id, ready, isTest: id === "fixture", missing, messages };
}
