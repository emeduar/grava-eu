import { describe, expect, it } from "vitest";
import { clampSegmentsToDuration } from "@/lib/transcription/clamp";

describe("clampSegmentsToDuration", () => {
  it("corta segmentos e palavras no fim real do áudio", () => {
    const out = clampSegmentsToDuration([
      { start: 4.2, end: 7.1, speaker: "0", text: "fim", confidence: 0.9, flags: [], words: [
        { start: 4.2, end: 7.1, speaker: "0", text: "fim", confidence: 0.9 },
      ] },
    ], 5);
    expect(out[0].end).toBe(5);
    expect(out[0].words?.[0].end).toBe(5);
  });

  it("descarta segmentos inteiros que começam depois do áudio", () => {
    expect(clampSegmentsToDuration([
      { start: 7, end: 8, speaker: "0", text: "fora", confidence: 0.9, flags: [] },
    ], 5)).toEqual([]);
  });
});
