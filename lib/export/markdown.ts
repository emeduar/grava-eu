import type { ExportOptions } from "./types";

/** Impede que o texto feche o comentário HTML antes da hora. */
function commentSafe(text: string): string {
  return text.replace(/--/g, "–").replace(/[\r\n]+/g, " ").trim();
}

/**
 * Prepara o Markdown para download: normaliza quebras de linha (LF), remove
 * BOM/espaços sobrando no fim das linhas e adiciona um comentário de cabeçalho com título
 * e data de geração (invisível quando o Markdown é renderizado).
 */
export function markdownToMarkdownFile(md: string, opts: ExportOptions): string {
  const generatedAt = (opts.generatedAt ?? new Date()).toISOString();
  const lines = ["<!--", `  title: ${commentSafe(opts.title)}`, `  generatedAt: ${generatedAt}`];
  if (opts.meta?.author) lines.push(`  author: ${commentSafe(opts.meta.author)}`);
  if (opts.meta?.subject) lines.push(`  subject: ${commentSafe(opts.meta.subject)}`);
  lines.push("  generator: Grava Eu", "-->");
  const body = md
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    // Mantém quebras forçadas ("  " no fim da linha) e remove os demais espaços finais.
    .replace(/[ \t]+$/gm, (m) => (/^ {2,}$/.test(m) ? "  " : ""))
    .trim();
  return `${lines.join("\n")}\n\n${body}\n`;
}
