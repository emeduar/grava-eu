import { describe, expect, it } from "vitest";
import {
  countSpeakers,
  flagOverlaps,
  flagSegment,
  normalizeSegments,
  segmentsFromWords,
  weightedConfidence,
} from "@/lib/transcription/normalize";
import type { TranscriptSegment } from "@/lib/transcription/types";

function seg(p: Partial<TranscriptSegment> & Pick<TranscriptSegment, "start" | "end">): TranscriptSegment {
  return { speaker: "0", text: "texto", confidence: 0.9, flags: [], ...p };
}

describe("normalizeSegments", () => {
  it("junta falas seguidas da mesma voz com pausa curta", () => {
    const out = normalizeSegments([
      seg({ start: 0, end: 2, text: "Bom dia," }),
      seg({ start: 2.5, end: 4, text: "pessoal." }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ start: 0, end: 4, text: "Bom dia, pessoal.", speaker: "0" });
  });

  it("não junta com pausa ≥ 1,5 s, voz diferente ou trecho longo", () => {
    expect(normalizeSegments([seg({ start: 0, end: 2 }), seg({ start: 3.5, end: 5 })])).toHaveLength(2);
    expect(normalizeSegments([seg({ start: 0, end: 2 }), seg({ start: 2.2, end: 5, speaker: "1" })])).toHaveLength(2);
    expect(normalizeSegments([seg({ start: 0, end: 25 }), seg({ start: 25.5, end: 31 })])).toHaveLength(2);
  });

  it("não junta trechos sem diarização nem trechos inaudíveis", () => {
    expect(normalizeSegments([seg({ start: 0, end: 1, speaker: null }), seg({ start: 1.1, end: 2, speaker: null })])).toHaveLength(2);
    expect(normalizeSegments([seg({ start: 0, end: 1 }), seg({ start: 1.1, end: 2, text: "" })])).toHaveLength(2);
  });

  it("confiança da junção é ponderada pela duração e palavras são concatenadas", () => {
    const out = normalizeSegments([
      seg({ start: 0, end: 3, confidence: 1, words: [{ text: "a", start: 0, end: 1, confidence: 1, speaker: "0" }] }),
      seg({ start: 3, end: 4, confidence: 0.6, words: [{ text: "b", start: 3, end: 4, confidence: 0.6, speaker: "0" }] }),
    ]);
    expect(out[0].confidence).toBeCloseTo(0.9);
    expect(out[0].words?.map((w) => w.text)).toEqual(["a", "b"]);
  });

  it("marca review (< 0,6), inaudible (texto vazio) e mantém o que o provedor marcou", () => {
    const out = normalizeSegments([
      seg({ start: 0, end: 1, confidence: 0.4 }),
      seg({ start: 5, end: 6, text: "   " }),
      seg({ start: 10, end: 11, text: "[Trecho inaudível]", flags: ["inaudible"] }),
    ]);
    expect(out[0].flags).toEqual(["review"]);
    expect(out[1]).toMatchObject({ text: "", flags: ["inaudible"] });
    expect(out[2].flags).toEqual(["inaudible"]);
  });

  it("fragmento de baixa confiança mantém a marca depois de juntado", () => {
    const out = normalizeSegments([seg({ start: 0, end: 5, confidence: 0.95 }), seg({ start: 5.2, end: 5.5, confidence: 0.3 })]);
    expect(out).toHaveLength(1);
    expect(out[0].flags).toContain("review");
  });

  it("marca overlap só quando vozes diferentes se sobrepõem > 0,3 s", () => {
    const out = normalizeSegments([
      seg({ start: 0, end: 5, speaker: "0" }),
      seg({ start: 4.5, end: 8, speaker: "1" }),
      seg({ start: 7.8, end: 10, speaker: "2" }),
    ]);
    expect(out[0].flags).toEqual(["overlap"]);
    expect(out[1].flags).toEqual(["overlap"]);
    expect(out[2].flags).toEqual([]);
  });

  it("ordena por início e nunca inventa texto", () => {
    const input = [seg({ start: 10, end: 11, text: "depois" }), seg({ start: 0, end: 1, text: "antes", speaker: "1" })];
    const out = normalizeSegments(input);
    expect(out.map((s) => s.text)).toEqual(["antes", "depois"]);
    expect(input[0].flags).toEqual([]); // não altera a entrada
  });
});

describe("auxiliares", () => {
  it("flagSegment e flagOverlaps", () => {
    expect(flagSegment(seg({ start: 0, end: 1, confidence: null })).flags).toEqual([]);
    expect(flagOverlaps([seg({ start: 0, end: 2, speaker: "0" }), seg({ start: 1, end: 3, speaker: "0" })])[0].flags).toEqual([]);
  });
  it("countSpeakers ignora null", () => {
    expect(countSpeakers([{ speaker: "A" }, { speaker: "B" }, { speaker: "A" }, { speaker: null }])).toBe(2);
  });
  it("weightedConfidence", () => {
    expect(weightedConfidence([])).toBeNull();
    expect(weightedConfidence([{ start: 0, end: 1, confidence: 0.5 }, { start: 1, end: 2, confidence: null }])).toBe(0.5);
  });
  it("segmentsFromWords agrupa por voz", () => {
    const out = segmentsFromWords([
      { text: "Olá,", start: 0, end: 0.4, confidence: 0.9, speaker: "0" },
      { text: "tudo?", start: 0.5, end: 0.9, confidence: 0.7, speaker: "0" },
      { text: "Tudo.", start: 1, end: 1.4, confidence: 0.8, speaker: "1" },
    ]);
    expect(out.map((s) => [s.speaker, s.text])).toEqual([
      ["0", "Olá, tudo?"],
      ["1", "Tudo."],
    ]);
    expect(out[0].confidence).toBeCloseTo(0.8);
  });
});
