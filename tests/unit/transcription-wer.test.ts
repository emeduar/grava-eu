import { describe, expect, it } from "vitest";
import { normalizeForWer, punctuationDensity, wordErrorDetails, wordErrorRate } from "@/lib/transcription/wer";

describe("WER", () => {
  it("texto idêntico (ignorando caixa e pontuação) = 0", () => {
    expect(wordErrorRate("Então, fica decidido!", "então fica decidido")).toBe(0);
  });
  it("conta substituição, remoção e inserção", () => {
    const d = wordErrorDetails("eu vou enviar o contrato", "eu vou mandar contrato amanhã");
    expect(d).toMatchObject({ substitutions: 1, deletions: 1, insertions: 1, referenceWords: 5 });
    expect(d.wer).toBeCloseTo(3 / 5);
  });
  it("acentos contam, salvo ignoreAccents", () => {
    expect(wordErrorRate("reunião às três", "reuniao as tres")).toBe(1);
    expect(wordErrorRate("reunião às três", "reuniao as tres", { ignoreAccents: true })).toBe(0);
  });
  it("referência vazia", () => {
    expect(wordErrorRate("", "")).toBe(0);
    expect(wordErrorRate("", "algo")).toBe(1);
    expect(wordErrorRate("algo", "")).toBe(1);
  });
  it("normalização mantém números e acentos", () => {
    expect(normalizeForWer("O orçamento ficou em R$ 12.500,00.")).toEqual(["o", "orçamento", "ficou", "em", "r", "1250000"]);
  });
  it("densidade de pontuação por 100 palavras", () => {
    // 3 sinais (, . ?) em 5 palavras = 60 por 100 palavras.
    expect(punctuationDensity("Bom dia, pessoal. Tudo bem?")).toBe(60);
    expect(punctuationDensity("Sim. Não.")).toBe(100);
    expect(punctuationDensity("")).toBe(0);
    expect(punctuationDensity("sem pontuação nenhuma")).toBe(0);
  });
});
