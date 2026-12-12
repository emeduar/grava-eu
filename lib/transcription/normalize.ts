/**
 * Normalização de segmentos (spec 7/8), comum a todos os provedores.
 * Funções puras: não acessam rede nem relógio e NUNCA inventam texto —
 * só juntam trechos existentes e marcam os problemáticos.
 */
import type { SegmentFlag, TranscriptSegment, TranscriptWord } from "./types";

export type NormalizeSettings = {
  maxMergeGapSeconds: number;
  maxSegmentSeconds: number;
  reviewBelowConfidence: number;
  minOverlapSeconds: number;
};

export const NORMALIZE_DEFAULTS: Readonly<NormalizeSettings> = {
  /** Junta falas seguidas da mesma voz quando a pausa é menor que isto (s). */
  maxMergeGapSeconds: 1.5,
  /** ...e o trecho resultante não passa deste tamanho (s). */
  maxSegmentSeconds: 30,
  /** Abaixo desta confiança o trecho é marcado para revisão. */
  reviewBelowConfidence: 0.6,
  /** Vozes diferentes sobrepostas por mais que isto (s) = fala simultânea. */
  minOverlapSeconds: 0.3,
};

export type NormalizeOptions = Partial<NormalizeSettings>;

const FLAG_ORDER: SegmentFlag[] = ["inaudible", "overlap", "review"];

function withFlag(flags: SegmentFlag[], flag: SegmentFlag): SegmentFlag[] {
  if (flags.includes(flag)) return flags;
  return sortFlags([...flags, flag]);
}

function sortFlags(flags: SegmentFlag[]): SegmentFlag[] {
  return FLAG_ORDER.filter((f) => flags.includes(f));
}

/** Média de confiança ponderada pela duração (ignora trechos sem confiança). */
export function weightedConfidence(segments: Pick<TranscriptSegment, "start" | "end" | "confidence">[]): number | null {
  let total = 0;
  let weight = 0;
  for (const s of segments) {
    if (s.confidence === null) continue;
    const w = Math.max(s.end - s.start, 0.001);
    total += s.confidence * w;
    weight += w;
  }
  return weight > 0 ? total / weight : null;
}

function joinText(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return `${a} ${b}`;
}

function canMerge(prev: TranscriptSegment, next: TranscriptSegment, opts: NormalizeSettings): boolean {
  if (prev.speaker === null || prev.speaker !== next.speaker) return false;
  // Trechos inaudíveis ficam isolados para a interface poder destacá-los.
  if (prev.flags.includes("inaudible") || next.flags.includes("inaudible")) return false;
  const gap = next.start - prev.end;
  if (gap >= opts.maxMergeGapSeconds) return false;
  return Math.max(prev.end, next.end) - prev.start <= opts.maxSegmentSeconds;
}

function merge(prev: TranscriptSegment, next: TranscriptSegment): TranscriptSegment {
  const words: TranscriptWord[] | undefined =
    prev.words || next.words ? [...(prev.words ?? []), ...(next.words ?? [])] : undefined;
  const merged: TranscriptSegment = {
    start: Math.min(prev.start, next.start),
    end: Math.max(prev.end, next.end),
    speaker: prev.speaker,
    text: joinText(prev.text, next.text),
    confidence: weightedConfidence([prev, next]),
    flags: sortFlags([...new Set([...prev.flags, ...next.flags])]),
  };
  if (words) merged.words = words;
  return merged;
}

/**
 * Aplica as marcações de um trecho isolado:
 * - `inaudible`: texto vazio (o provedor também pode já ter marcado);
 * - `review`: confiança abaixo do limite.
 */
export function flagSegment(segment: TranscriptSegment, options: NormalizeOptions = {}): TranscriptSegment {
  const opts = { ...NORMALIZE_DEFAULTS, ...options };
  let flags = sortFlags(segment.flags);
  if (segment.text.trim() === "") flags = withFlag(flags, "inaudible");
  if (segment.confidence !== null && segment.confidence < opts.reviewBelowConfidence) flags = withFlag(flags, "review");
  return { ...segment, flags };
}

/** Marca `overlap` nos trechos de vozes diferentes que se sobrepõem por mais de `minOverlapSeconds`. */
export function flagOverlaps(segments: TranscriptSegment[], options: NormalizeOptions = {}): TranscriptSegment[] {
  const opts = { ...NORMALIZE_DEFAULTS, ...options };
  const out = segments.map((s) => ({ ...s, flags: [...s.flags] }));
  const order = out.map((_, i) => i).sort((a, b) => out[a].start - out[b].start);
  for (let x = 0; x < order.length; x++) {
    const a = out[order[x]];
    for (let y = x + 1; y < order.length; y++) {
      const b = out[order[y]];
      if (b.start >= a.end) break;
      if (a.speaker === null || b.speaker === null || a.speaker === b.speaker) continue;
      const overlap = Math.min(a.end, b.end) - b.start;
      if (overlap > opts.minOverlapSeconds) {
        a.flags = withFlag(a.flags, "overlap");
        b.flags = withFlag(b.flags, "overlap");
      }
    }
  }
  return out;
}

/**
 * Pipeline completo: ordena, marca cada fragmento (para que um fragmento de
 * baixa confiança continue sinalizado depois de juntado), junta falas
 * seguidas da mesma voz e, por fim, marca sobreposições.
 */
export function normalizeSegments(segments: TranscriptSegment[], options: NormalizeOptions = {}): TranscriptSegment[] {
  const opts = { ...NORMALIZE_DEFAULTS, ...options };
  const sorted = segments
    .map((s) => flagSegment({ ...s, text: s.text.trim() }, opts))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const merged: TranscriptSegment[] = [];
  for (const seg of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && canMerge(prev, seg, opts)) merged[merged.length - 1] = merge(prev, seg);
    else merged.push(seg);
  }
  return flagOverlaps(merged, opts);
}

/** Número de vozes distintas encontradas (ignora trechos sem diarização). */
export function countSpeakers(segments: Pick<TranscriptSegment, "speaker">[]): number {
  return new Set(segments.map((s) => s.speaker).filter((s): s is string => s !== null)).size;
}

/**
 * Agrupa palavras soltas em trechos por voz, para quando o provedor não
 * devolve falas prontas (ex.: Deepgram sem `utterances`).
 */
export function segmentsFromWords(words: TranscriptWord[], options: NormalizeOptions = {}): TranscriptSegment[] {
  const opts = { ...NORMALIZE_DEFAULTS, ...options };
  const out: TranscriptSegment[] = [];
  let current: TranscriptWord[] = [];
  const flush = () => {
    if (current.length === 0) return;
    const first = current[0];
    const last = current[current.length - 1];
    const confs = current.map((w) => w.confidence).filter((c): c is number => c !== null);
    out.push({
      start: first.start,
      end: last.end,
      speaker: first.speaker,
      text: current.map((w) => w.text).join(" "),
      confidence: confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : null,
      flags: [],
      words: current,
    });
    current = [];
  };
  for (const w of words) {
    const prev = current[current.length - 1];
    if (prev && (prev.speaker !== w.speaker || w.start - prev.end >= opts.maxMergeGapSeconds)) flush();
    current.push(w);
  }
  flush();
  return out;
}
