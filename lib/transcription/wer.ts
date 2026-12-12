/**
 * Métricas de qualidade de transcrição (funções puras), usadas no script de
 * comparação de provedores.
 */

export type WerOptions = {
  /** true = "reunião" e "reuniao" contam como a mesma palavra. */
  ignoreAccents?: boolean;
};

/**
 * Normaliza um texto em português para comparação: minúsculas, sem
 * pontuação, espaços únicos. Acentos são mantidos, salvo `ignoreAccents`.
 */
export function normalizeForWer(text: string, options: WerOptions = {}): string[] {
  let t = text.normalize("NFC").toLocaleLowerCase("pt-BR");
  if (options.ignoreAccents) t = t.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
  // Separadores numéricos ("12.500", "3,5") ficam juntos; o resto da pontuação vira espaço.
  t = t.replace(/(\p{N})[.,](?=\p{N})/gu, "$1");
  t = t.replace(/[^\p{L}\p{N}\p{M}]+/gu, " ");
  return t.split(" ").filter(Boolean);
}

export type WerDetails = {
  wer: number;
  substitutions: number;
  deletions: number;
  insertions: number;
  referenceWords: number;
  hypothesisWords: number;
};

/** Distância de Levenshtein entre listas de palavras, com a decomposição dos erros. */
export function wordErrorDetails(reference: string, hypothesis: string, options: WerOptions = {}): WerDetails {
  const ref = normalizeForWer(reference, options);
  const hyp = normalizeForWer(hypothesis, options);
  const n = ref.length;
  const m = hyp.length;

  // Cada célula guarda [custo, substituições, remoções, inserções]. Em caso de
  // empate no custo, fica o alinhamento com MAIS acertos (menos substituições
  // + remoções), que é o que um humano faria ao comparar os textos.
  type Cell = [number, number, number, number];
  const better = (a: Cell, b: Cell) => a[0] < b[0] || (a[0] === b[0] && a[1] + a[2] < b[1] + b[2]);
  let prev: Cell[] = Array.from({ length: m + 1 }, (_, j) => [j, 0, 0, j] as Cell);
  for (let i = 1; i <= n; i++) {
    const row: Cell[] = [[i, 0, i, 0]];
    for (let j = 1; j <= m; j++) {
      const diag = prev[j - 1];
      const del = prev[j];
      const ins = row[j - 1];
      const candidates: Cell[] = [
        ref[i - 1] === hyp[j - 1] ? diag : [diag[0] + 1, diag[1] + 1, diag[2], diag[3]],
        [del[0] + 1, del[1], del[2] + 1, del[3]],
        [ins[0] + 1, ins[1], ins[2], ins[3] + 1],
      ];
      row.push(candidates.reduce((best, c) => (better(c, best) ? c : best)));
    }
    prev = row;
  }
  const [cost, substitutions, deletions, insertions] = prev[m];
  const wer = n === 0 ? (m === 0 ? 0 : 1) : cost / n;
  return { wer, substitutions, deletions, insertions, referenceWords: n, hypothesisWords: m };
}

/**
 * Taxa de erro de palavras (WER): (substituições + remoções + inserções) /
 * palavras da referência. 0 = perfeito; pode passar de 1. Referência vazia:
 * 0 se a hipótese também for vazia, senão 1.
 */
export function wordErrorRate(reference: string, hypothesis: string, options: WerOptions = {}): number {
  return wordErrorDetails(reference, hypothesis, options).wer;
}

/**
 * Sinais de pontuação (. , ; : ! ? …) a cada 100 palavras. Ajuda a ver se o
 * provedor entrega texto legível ou um bloco corrido.
 */
export function punctuationDensity(text: string): number {
  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  if (words === 0) return 0;
  const marks = (text.match(/[.,;:!?…]/g) ?? []).length;
  return (marks / words) * 100;
}
