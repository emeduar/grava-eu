import type { TranscriptSegment, TranscriptWord } from "./types";

function clampWord(word: TranscriptWord, duration: number): TranscriptWord | null {
  if (!Number.isFinite(word.start) || !Number.isFinite(word.end) || word.start >= duration) return null;
  const start = Math.max(0, word.start);
  const end = Math.min(duration, Math.max(start, word.end));
  return { ...word, start, end };
}

/** Discards and clips provider timestamps that fall outside the uploaded audio. */
export function clampSegmentsToDuration(segments: TranscriptSegment[], duration: number | null | undefined): TranscriptSegment[] {
  if (duration === null || duration === undefined || !Number.isFinite(duration) || duration <= 0) return segments;
  return segments.flatMap((segment) => {
    if (!Number.isFinite(segment.start) || !Number.isFinite(segment.end) || segment.start >= duration) return [];
    const start = Math.max(0, segment.start);
    const end = Math.min(duration, Math.max(start, segment.end));
    const words = segment.words?.map((word) => clampWord(word, duration)).filter((word): word is TranscriptWord => word !== null);
    return [{ ...segment, start, end, ...(segment.words ? { words } : {}) }];
  });
}
