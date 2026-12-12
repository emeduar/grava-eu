/**
 * Provedor AssemblyAI (API assíncrona: envia o pedido e consulta até concluir).
 *
 * Conferido em assemblyai.com/docs em 12/12/2026:
 * - POST /v2/transcript com `audio_url`, `speech_models` (lista; o singular
 *   `speech_model` está obsoleto), `language_code: "pt"`, `speaker_labels`,
 *   `speakers_expected`, `keyterms_prompt` (até 1000 termos no
 *   AssemblyAI-STT-3.7 / 200 no Universal-2; no máximo 6 palavras por termo);
 * - GET /v2/transcript/{id} até `status` = completed | error;
 * - POST /v2/upload (bytes crus) devolve `upload_url`;
 * - cabeçalho `authorization: <chave>` (sem "Bearer");
 * - tempos de `utterances`/`words` em milissegundos.
 * Preço (assemblyai.com/pricing, atualizado em 10/11/2026): AssemblyAI-STT-3.7
 * US$ 0,21/h, Universal-2 US$ 0,15/h; diarização +US$ 0,02/h; keyterms +US$ 0,05/h.
 */
import { ProviderError } from "@/lib/providers/errors";
import { clampConfidence, fetchOrThrow, readJson, sleep } from "./http";
import { normalizeSegments, segmentsFromWords, weightedConfidence } from "./normalize";
import type {
  NormalizedTranscript,
  TranscribeInput,
  TranscriptSegment,
  TranscriptWord,
  TranscriptionProvider,
} from "./types";

export const ASSEMBLYAI_DEFAULT_MODEL = "assemblyai-stt-3-7";
/** Modelo de reserva, listado depois do principal em `speech_models`. */
export const ASSEMBLYAI_FALLBACK_MODEL = "universal-2";
export const ASSEMBLYAI_BASE_URL = "https://api.assemblyai.com";
/** Servidor na União Europeia (opção para reduzir transferência aos EUA). */
export const ASSEMBLYAI_EU_BASE_URL = "https://api.eu.assemblyai.com";
/** US$ por hora de áudio (sem adicionais). Conferido em 12/12/2026. */
export const ASSEMBLYAI_USD_PER_HOUR: Record<string, number> = {
  "assemblyai-stt-3-7": 0.21,
  "universal-3-5-pro": 0.21,
  "universal-2": 0.15,
};
export const ASSEMBLYAI_DIARIZATION_USD_PER_HOUR = 0.02;
export const ASSEMBLYAI_KEYTERMS_USD_PER_HOUR = 0.05;

export type AssemblyAIOptions = {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  /** Intervalo entre consultas de status (padrão 3 s). */
  pollIntervalMs?: number;
  /** Tempo máximo de espera pela transcrição (padrão 30 min). */
  timeoutMs?: number;
};

// ---- Formato da resposta (apenas os campos usados) ----

type AssemblyWord = { text: string; start: number; end: number; confidence?: number; speaker?: string | null };

type AssemblyUtterance = {
  speaker?: string | null;
  start: number;
  end: number;
  text: string;
  confidence?: number;
  words?: AssemblyWord[];
};

export type AssemblyTranscript = {
  id: string;
  status: "queued" | "processing" | "completed" | "error";
  error?: string | null;
  text?: string | null;
  language_code?: string | null;
  audio_duration?: number | null;
  confidence?: number | null;
  speech_model_used?: string | null;
  utterances?: AssemblyUtterance[] | null;
  words?: AssemblyWord[] | null;
};

/** "pt-BR" → "pt" (a AssemblyAI usa o código do idioma sem região para português). */
export function assemblyLanguageCode(language: string): string {
  const primary = (language || "pt").toLowerCase().split(/[-_]/)[0];
  return primary || "pt";
}

/** Corpo do POST /v2/transcript. Exportado para testes. */
export function buildAssemblyRequest(model: string, input: TranscribeInput): Record<string, unknown> {
  const speechModels = model === ASSEMBLYAI_FALLBACK_MODEL ? [model] : [model, ASSEMBLYAI_FALLBACK_MODEL];
  const body: Record<string, unknown> = {
    audio_url: input.audioUrl,
    speech_models: speechModels,
    language_code: assemblyLanguageCode(input.language),
    punctuate: true,
    format_text: true,
    speaker_labels: true,
  };
  if (input.expectedSpeakers && input.expectedSpeakers > 0) body.speakers_expected = input.expectedSpeakers;
  const limit = model === ASSEMBLYAI_FALLBACK_MODEL ? 200 : 1000;
  const terms = [...new Set((input.vocabulary ?? []).map((t) => t.trim()).filter(Boolean))]
    .filter((t) => t.split(/\s+/).length <= 6)
    .slice(0, limit);
  if (terms.length > 0) body.keyterms_prompt = terms;
  return body;
}

const ms = (v: number) => v / 1000;

function toWord(w: AssemblyWord): TranscriptWord {
  return {
    text: w.text,
    start: ms(w.start),
    end: ms(w.end),
    confidence: clampConfidence(w.confidence),
    speaker: w.speaker ?? null,
  };
}

/** Converte a transcrição concluída para o formato do app (função pura). */
export function normalizeAssemblyTranscript(body: AssemblyTranscript, ctx: { model: string }): NormalizedTranscript {
  let raw: TranscriptSegment[];
  if (body.utterances && body.utterances.length > 0) {
    raw = body.utterances.map((u) => {
      const seg: TranscriptSegment = {
        start: ms(u.start),
        end: ms(u.end),
        speaker: u.speaker ?? null,
        text: u.text ?? "",
        confidence: clampConfidence(u.confidence),
        flags: [],
      };
      if (u.words) seg.words = u.words.map(toWord);
      return seg;
    });
  } else {
    raw = segmentsFromWords((body.words ?? []).map(toWord));
  }
  const segments = normalizeSegments(raw);
  return {
    provider: "assemblyai",
    model: body.speech_model_used ?? ctx.model,
    language: body.language_code ?? null,
    durationSeconds: body.audio_duration ?? null,
    confidence: clampConfidence(body.confidence) ?? weightedConfidence(segments),
    segments,
    isTest: false,
    requestId: body.id ?? null,
  };
}

export function assemblyUsdPerHour(model: string): number | null {
  const base = ASSEMBLYAI_USD_PER_HOUR[model];
  return base === undefined ? null : Math.round((base + ASSEMBLYAI_DIARIZATION_USD_PER_HOUR) * 1000) / 1000;
}

const AUDIO_ERROR = /(audio|file|media|download|decode|format|duration|no spoken|does not appear|unsupported)/i;

function transcriptFailed(message: string): ProviderError {
  if (AUDIO_ERROR.test(message)) {
    return new ProviderError(
      "provider_bad_audio",
      "O serviço de transcrição não conseguiu ler este áudio. O formato pode não ser suportado, o arquivo está danificado ou não há fala.",
      false,
    );
  }
  return new ProviderError(
    "provider_failed",
    "O serviço de transcrição falhou ao processar o áudio. Vamos tentar de novo.",
    true,
  );
}

export function createAssemblyAIProvider(options: AssemblyAIOptions): TranscriptionProvider {
  const model = options.model || ASSEMBLYAI_DEFAULT_MODEL;
  const base = options.baseUrl ?? ASSEMBLYAI_BASE_URL;
  const pollIntervalMs = options.pollIntervalMs ?? 3000;
  const timeoutMs = options.timeoutMs ?? 30 * 60 * 1000;
  const headers = { authorization: options.apiKey, "content-type": "application/json" };

  return {
    id: "assemblyai",
    model,
    usdPerHour: assemblyUsdPerHour(model),
    async transcribe(input: TranscribeInput) {
      const submitted = await readJson<AssemblyTranscript>(
        await fetchOrThrow(`${base}/v2/transcript`, {
          method: "POST",
          headers,
          body: JSON.stringify(buildAssemblyRequest(model, input)),
          signal: input.signal,
        }),
      );
      if (!submitted.id) {
        throw new ProviderError(
          "provider_invalid_response",
          "O serviço de transcrição respondeu de forma inesperada. Vamos tentar de novo.",
          true,
        );
      }
      const deadline = Date.now() + timeoutMs;
      let current = submitted;
      while (current.status !== "completed") {
        if (current.status === "error") throw transcriptFailed(current.error ?? "");
        if (Date.now() >= deadline) {
          throw new ProviderError(
            "provider_timeout",
            "A transcrição está demorando mais que o normal. Vamos tentar de novo.",
            true,
          );
        }
        await sleep(pollIntervalMs, input.signal);
        current = await readJson<AssemblyTranscript>(
          await fetchOrThrow(`${base}/v2/transcript/${encodeURIComponent(submitted.id)}`, {
            method: "GET",
            headers: { authorization: options.apiKey },
            signal: input.signal,
          }),
        );
      }
      return normalizeAssemblyTranscript(current, { model });
    },
  };
}

/**
 * Envia os bytes do áudio ao armazenamento temporário da AssemblyAI e devolve
 * a `upload_url` (só acessível pelos servidores da AssemblyAI, com a mesma
 * chave). Usada pelo script de comparação com arquivos locais.
 */
export async function assemblyaiUploadBytes(
  options: Pick<AssemblyAIOptions, "apiKey" | "baseUrl">,
  audio: Uint8Array,
  signal?: AbortSignal,
): Promise<string> {
  const base = options.baseUrl ?? ASSEMBLYAI_BASE_URL;
  const res = await fetchOrThrow(`${base}/v2/upload`, {
    method: "POST",
    headers: { authorization: options.apiKey, "content-type": "application/octet-stream" },
    body: new Uint8Array(audio),
    signal,
  });
  const json = await readJson<{ upload_url?: string }>(res);
  if (!json.upload_url) {
    throw new ProviderError(
      "provider_invalid_response",
      "O serviço de transcrição não devolveu o endereço do arquivo enviado.",
      true,
    );
  }
  return json.upload_url;
}
