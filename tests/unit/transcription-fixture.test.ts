import { describe, expect, it } from "vitest";
import {
  buildFixtureSegments,
  createFixtureProvider,
  FIXTURE_DEFAULT_DURATION_SECONDS,
  FIXTURE_TEXT,
} from "@/lib/transcription/fixture";

const input = { audioUrl: "https://exemplo.invalid/audio.m4a", language: "pt-BR" };

describe("provedor fixture (teste)", () => {
  it("marca isTest e usa custo zero", async () => {
    const provider = createFixtureProvider();
    expect(provider.id).toBe("fixture");
    expect(provider.usdPerHour).toBe(0);
    const t = await provider.transcribe(input);
    expect(t).toMatchObject({ provider: "fixture", isTest: true, language: "pt-BR" });
    expect(t.durationSeconds).toBe(FIXTURE_DEFAULT_DURATION_SECONDS);
  });

  it("é determinístico", async () => {
    const provider = createFixtureProvider();
    const a = await provider.transcribe({ ...input, durationSeconds: 600 });
    const b = await createFixtureProvider().transcribe({ ...input, durationSeconds: 600 });
    expect(a).toEqual(b);
  });

  it("contém as frases de decisão, tarefas, valor e pendência", () => {
    for (const frase of [
      "Então fica decidido: vamos revisar a proposta comercial",
      "Eu vou enviar o contrato até sexta-feira",
      "Alguém precisa revisar o orçamento final",
      "R$ 12 mil",
    ]) {
      expect(FIXTURE_TEXT).toContain(frase);
    }
  });

  it("tem um trecho inaudível e um marcado para revisão", async () => {
    const { segments } = await createFixtureProvider().transcribe(input);
    const inaudible = segments.filter((s) => s.flags.includes("inaudible"));
    expect(inaudible).toHaveLength(1);
    expect(inaudible[0].text).toBe("[Trecho inaudível]");
    expect(inaudible[0].flags).not.toContain("review");
    const review = segments.filter((s) => s.flags.includes("review"));
    expect(review).toHaveLength(1);
    expect(review[0].confidence).toBeLessThan(0.6);
  });

  it("tem três vozes", async () => {
    const { segments } = await createFixtureProvider().transcribe(input);
    expect(new Set(segments.map((s) => s.speaker))).toEqual(new Set(["0", "1", "2"]));
  });

  it("espalha os trechos pela duração informada, em ordem e sem sobreposição", async () => {
    for (const duration of [60, 180, 3600]) {
      const t = await createFixtureProvider().transcribe({ ...input, durationSeconds: duration });
      expect(t.durationSeconds).toBe(duration);
      const segs = t.segments;
      expect(segs[0].start).toBeGreaterThanOrEqual(0);
      expect(segs[segs.length - 1].end).toBeLessThanOrEqual(duration);
      // ocupa quase todo o áudio
      expect(segs[segs.length - 1].end).toBeGreaterThan(duration * 0.95);
      for (let i = 1; i < segs.length; i++) expect(segs[i].start).toBeGreaterThanOrEqual(segs[i - 1].end);
      for (const s of segs) {
        expect(s.end).toBeGreaterThan(s.start);
        expect(s.words?.map((w) => w.text).join(" ")).toBe(s.text);
      }
    }
  });

  it("duração longa escala proporcionalmente", () => {
    const short = buildFixtureSegments(100);
    const long = buildFixtureSegments(1000);
    expect(long).toHaveLength(short.length);
    long.forEach((s, i) => expect(s.end).toBeCloseTo(short[i].end * 10, 1));
  });

  it("respeita a duração real de um áudio curto", async () => {
    const t = await createFixtureProvider().transcribe({ ...input, durationSeconds: 5 });
    expect(t.durationSeconds).toBe(5);
    expect(t.segments.at(-1)?.end).toBeLessThanOrEqual(5);
    expect(t.segments.some((segment) => segment.flags.includes("inaudible"))).toBe(true);
  });

  it("usa a duração padrão das opções", async () => {
    const t = await createFixtureProvider({ durationSeconds: 900 }).transcribe(input);
    expect(t.durationSeconds).toBe(900);
  });

  it("respeita o cancelamento", async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(createFixtureProvider().transcribe({ ...input, signal: ctrl.signal })).rejects.toThrow();
  });
});
