import { describe, expect, it } from "vitest";
import { activeSegmentIndex, formatSpeakingTime, speakerStats } from "@/lib/speakers";

describe("speakerStats", () => {
  it("soma tempo, intervenções e percentuais que fecham 100", () => {
    const segs = [
      { id: "1", start: 0, end: 10, speakerId: "a" },
      { id: "2", start: 10, end: 20, speakerId: "a" },
      { id: "3", start: 20, end: 25, speakerId: "b" },
      { id: "4", start: 25, end: 40, speakerId: "a" },
      { id: "5", start: 40, end: 47, speakerId: "c" },
    ];
    const st = speakerStats(segs);
    expect(st.get("a")).toMatchObject({ seconds: 35, turns: 2, firstSegmentId: "1" });
    expect(st.get("b")).toMatchObject({ seconds: 5, turns: 1 });
    const total = [...st.values()].reduce((a, s) => a + s.percent, 0);
    expect(total).toBe(100);
    expect(st.get("a")!.percent).toBe(74);
  });
  it("ignora trechos sem voz", () => {
    expect(speakerStats([{ id: "1", start: 0, end: 5, speakerId: null }]).size).toBe(0);
  });
});

describe("formatação e sincronização", () => {
  it("formata tempo de fala", () => {
    expect(formatSpeakingTime(42)).toBe("42 s");
    expect(formatSpeakingTime(21 * 60)).toBe("21 min");
    expect(formatSpeakingTime(95 * 60)).toBe("1 h 35 min");
  });
  it("acha o trecho tocando", () => {
    const segs = [
      { start: 0, end: 4 },
      { start: 5, end: 9 },
      { start: 20, end: 25 },
    ];
    expect(activeSegmentIndex(segs, 6)).toBe(1);
    expect(activeSegmentIndex(segs, 15)).toBe(-1);
    expect(activeSegmentIndex(segs, 21)).toBe(2);
  });
});
