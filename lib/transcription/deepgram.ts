/**
 * Provedor Deepgram (API de áudio pré-gravado, POST /v1/listen).
 *
 * Parâmetros conferidos em developers.deepgram.com em 12/12/2026:
 * - `model=nova-3` suporta `language=pt-BR` (monolíngue);
 * - diarização via `diarize_model=latest` (o antigo `diarize` está obsoleto e
 *   NÃO pode ser enviado junto — a API rejeita);
 * - `keyterm` (repetido) só funciona no Nova-3; `keywords` só nos modelos antigos;
 * - autenticação `Authorization: Token <chave>`.
 * Preço (deepgram.com/pricing, pay-as-you-go): Nova-3 monolíngue US$ 0,0043/min
 * (US$ 0,258/h), diarização e smart format incluídos; keyterm +US$ 0,0013/min.
 */
import { clampConfidence, fetchOrThrow, readJson } from "./http";
import { normalizeSegments, segmentsFromWords, weightedConfidence } from "./normalize";
import type {
  NormalizedTranscript,
  TranscribeInput,
  TranscriptSegment,
  TranscriptWord,
  TranscriptionProvider,
} from "./types";

export const DEEPGRAM_DEFAULT_MODEL = "nova-3";
export const DEEPGRAM_BASE_URL = "https://api.deepgram.com";
/** US$ por minuto (pay-as-you-go, pré-gravado). Conferido em 12/12/2026. */
export const DEEPGRAM_USD_PER_MINUTE: Record<string, number> = {
  "nova-3": 0.0043,
  "nova-3-multilingual": 0.0052,
};
/** Adicional do keyterm prompting, US$/min. */
export const DEEPGRAM_KEYTERM_USD_PER_MINUTE = 0.0013;
/** Limite prático de termos (a API aceita até 500 tokens no total). */
const MAX_KEYTERMS = 100;

export type DeepgramOptions = {
  apiKey: string;
  model?: string;
  baseUrl?: string;
};

// ---- Formato da resposta (apenas os campos usados) ----

type DeepgramWord = {
  word: string;
  punctuated_word?: string;
  start: number;
  end: number;
  confidence?: number;
  speaker?: number;
  speaker_confidence?: number;
};

type DeepgramUtterance = {
  start: number;
  end: number;
  confidence?: number;
  channel?: number;
  transcript: string;
  words?: DeepgramWord[];
  speaker?: number;
  id?: string;
};

export type DeepgramResponse = {
  metadata?: {
    request_id?: string;
    duration?: number;
    models?: string[];
  };
  results?: {
    channels?: {
      detected_language?: string;
      alternatives?: { transcript?: string; confidence?: number; words?: DeepgramWord[] }[];
    }[];
    utterances?: DeepgramUtterance[];
  };
};

/** Monta a query string do /v1/listen. Exportado para testes. */
export function buildDeepgramQuery(model: string, input: Omit<TranscribeInput, "audioUrl">): URLSearchParams {
  const q = new URLSearchParams({
    model,
    language: input.language || "pt-BR",
    diarize_model: "latest",
    punctuate: "true",
    smart_format: "true",
    utterances: "true",
  });
  const terms = [...new Set((input.vocabulary ?? []).map((t) => t.trim()).filter(Boolean))].slice(0, MAX_KEYTERMS);
  for (const term of terms) {
    if (model.startsWith("nova-3")) q.append("keyterm", term);
    else q.append("keywords", term);
  }
  return q;
}

function toWord(w: DeepgramWord): TranscriptWord {
  return {
    text: w.punctuated_word ?? w.word,
    start: w.start,
    end: w.end,
    confidence: clampConfidence(w.confidence),
    speaker: typeof w.speaker === "number" ? String(w.speaker) : null,
  };
}

/** Converte a resposta do Deepgram para o formato do app (função pura). */
export function normalizeDeepgramResponse(
  body: DeepgramResponse,
  ctx: { model: string; language: string },
): NormalizedTranscript {
  const utterances = body.results?.utterances;
  let raw: TranscriptSegment[];
  if (utterances && utterances.length > 0) {
    raw = utterances.map((u) => {
      const seg: TranscriptSegment = {
        start: u.start,
        end: u.end,
        speaker: typeof u.speaker === "number" ? String(u.speaker) : null,
        text: u.transcript ?? "",
        confidence: clampConfidence(u.confidence),
        flags: [],
      };
      if (u.words) seg.words = u.words.map(toWord);
      return seg;
    });
  } else {
    const words = body.results?.channels?.[0]?.alternatives?.[0]?.words ?? [];
    raw = segmentsFromWords(words.map(toWord));
  }
  const segments = normalizeSegments(raw);
  const alt = body.results?.channels?.[0]?.alternatives?.[0];
  return {
    provider: "deepgram",
    model: ctx.model,
    language: body.results?.channels?.[0]?.detected_language ?? ctx.language,
    durationSeconds: body.metadata?.duration ?? null,
    confidence: clampConfidence(alt?.confidence) ?? weightedConfidence(segments),
    segments,
    isTest: false,
    requestId: body.metadata?.request_id ?? null,
  };
}

export function deepgramUsdPerHour(model: string): number | null {
  const perMin = DEEPGRAM_USD_PER_MINUTE[model];
  return perMin === undefined ? null : Math.round(perMin * 60 * 1000) / 1000;
}

async function callListen(
  opts: DeepgramOptions,
  model: string,
  input: Omit<TranscribeInput, "audioUrl">,
  body: BodyInit,
  contentType: string,
): Promise<NormalizedTranscript> {
  const base = opts.baseUrl ?? DEEPGRAM_BASE_URL;
  const query = buildDeepgramQuery(model, input);
  const res = await fetchOrThrow(`${base}/v1/listen?${query.toString()}`, {
    method: "POST",
    headers: { Authorization: `Token ${opts.apiKey}`, "Content-Type": contentType },
    body,
    signal: input.signal,
  });
  const json = await readJson<DeepgramResponse>(res);
  return normalizeDeepgramResponse(json, { model, language: input.language });
}

export function createDeepgramProvider(options: DeepgramOptions): TranscriptionProvider {
  const model = options.model || DEEPGRAM_DEFAULT_MODEL;
  return {
    id: "deepgram",
    model,
    usdPerHour: deepgramUsdPerHour(model),
    transcribe(input: TranscribeInput) {
      return callListen(options, model, input, JSON.stringify({ url: input.audioUrl }), "application/json");
    },
  };
}

/**
 * Variante que envia os bytes do áudio direto no corpo (sem URL).
 * Usada pelo script de comparação com arquivos locais.
 */
export function deepgramTranscribeBytes(
  options: DeepgramOptions,
  audio: Uint8Array,
  mime: string,
  input: Omit<TranscribeInput, "audioUrl">,
): Promise<NormalizedTranscript> {
  const model = options.model || DEEPGRAM_DEFAULT_MODEL;
  return callListen(options, model, input, new Uint8Array(audio), mime);
}
