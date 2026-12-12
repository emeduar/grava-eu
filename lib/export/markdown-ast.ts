import { marked, type Token, type Tokens } from "marked";

/**
 * Modelo de blocos interno usado pelos exportadores (PDF/DOCX).
 *
 * O Markdown é lido com `marked.lexer` e reduzido a um conjunto pequeno e
 * previsível de blocos. Nenhum HTML é gerado: tags HTML embutidas são
 * descartadas (com exceção de `<br>`, que vira quebra de linha), links viram
 * texto simples e entidades HTML comuns são decodificadas.
 */

export type InlineRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strike?: boolean;
};

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export type ListItem = {
  runs: InlineRun[];
  /** Sub-itens (apenas um nível; níveis mais profundos são achatados aqui). */
  children: InlineRun[][];
};

export type Signature = {
  /** Primeira linha abaixo da linha de assinatura (normalmente o nome). */
  name: string;
  /** Linhas seguintes (cargo, empresa, documento…). */
  details: string[];
};

export type TableAlign = "left" | "center" | "right" | null;

export type Block =
  | { type: "heading"; level: HeadingLevel; runs: InlineRun[] }
  | { type: "paragraph"; runs: InlineRun[] }
  | { type: "list"; ordered: boolean; start: number; items: ListItem[] }
  | {
      type: "table";
      header: InlineRun[][];
      rows: InlineRun[][][];
      align: TableAlign[];
    }
  | { type: "blockquote"; runs: InlineRun[] }
  | { type: "code"; text: string }
  | { type: "hr" }
  | { type: "signatures"; items: Signature[] };

type Style = Omit<InlineRun, "text">;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ordm: "º",
  ordf: "ª",
  deg: "°",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  laquo: "«",
  raquo: "»",
};

/** Decodifica entidades HTML comuns (`&amp;`, `&#231;`, `&#xE7;`, …). */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match;
      if (code >= 0xd800 && code <= 0xdfff) return match;
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

function sameStyle(a: Style, b: Style): boolean {
  return !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.code === !!b.code && !!a.strike === !!b.strike;
}

function push(runs: InlineRun[], text: string, style: Style): void {
  if (!text) return;
  const last = runs[runs.length - 1];
  if (last && sameStyle(last, style)) {
    last.text += text;
    return;
  }
  const run: InlineRun = { text };
  if (style.bold) run.bold = true;
  if (style.italic) run.italic = true;
  if (style.code) run.code = true;
  if (style.strike) run.strike = true;
  runs.push(run);
}

function walkInline(tokens: Token[] | undefined, style: Style, out: InlineRun[]): void {
  if (!tokens) return;
  for (const token of tokens) {
    switch (token.type) {
      case "text": {
        const t = token as Tokens.Text;
        if (t.tokens && t.tokens.length > 0) walkInline(t.tokens, style, out);
        else push(out, decodeEntities(t.text), style);
        break;
      }
      case "escape":
        push(out, (token as Tokens.Escape).text, style);
        break;
      case "strong":
        walkInline((token as Tokens.Strong).tokens, { ...style, bold: true }, out);
        break;
      case "em":
        walkInline((token as Tokens.Em).tokens, { ...style, italic: true }, out);
        break;
      case "del":
        walkInline((token as Tokens.Del).tokens, { ...style, strike: true }, out);
        break;
      case "codespan":
        push(out, decodeEntities((token as Tokens.Codespan).text), { ...style, code: true });
        break;
      case "link":
        walkInline((token as Tokens.Link).tokens, style, out);
        break;
      case "image":
        push(out, decodeEntities((token as Tokens.Image).text), style);
        break;
      case "br":
        push(out, "\n", style);
        break;
      case "checkbox":
        push(out, (token as Tokens.Checkbox).checked ? "[x] " : "[ ] ", style);
        break;
      case "html": {
        const raw = (token as Tokens.HTML).text;
        if (/^<br\s*\/?>$/i.test(raw.trim())) push(out, "\n", style);
        else if (!/^<\/?[a-z][^>]*>$/i.test(raw.trim()) && !/^<!--/.test(raw.trim())) {
          push(out, decodeEntities(stripTags(raw)), style);
        }
        break;
      }
      default: {
        const generic = token as { text?: unknown; tokens?: Token[] };
        if (generic.tokens) walkInline(generic.tokens, style, out);
        else if (typeof generic.text === "string") push(out, decodeEntities(generic.text), style);
      }
    }
  }
}

function stripTags(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]*>/g, "");
}

/** Remove espaços/quebras sobrando no início e no fim de uma sequência de runs. */
function trimRuns(runs: InlineRun[]): InlineRun[] {
  const out = runs.map((r) => ({ ...r }));
  while (out.length && !out[0].text.replace(/^[ \t\n]+/, "")) out.shift();
  while (out.length && !out[out.length - 1].text.replace(/[ \t\n]+$/, "")) out.pop();
  if (out.length) {
    out[0].text = out[0].text.replace(/^[ \t\n]+/, "");
    out[out.length - 1].text = out[out.length - 1].text.replace(/[ \t\n]+$/, "");
  }
  // Espaços no fim de cada linha (quebras "  \n" do Markdown) não interessam.
  for (const r of out) r.text = r.text.replace(/[ \t]+\n/g, "\n");
  return out;
}

export function inlineRuns(tokens: Token[] | undefined): InlineRun[] {
  const out: InlineRun[] = [];
  walkInline(tokens, {}, out);
  return trimRuns(out);
}

export function plainText(runs: InlineRun[]): string {
  return runs.map((r) => r.text).join("");
}

function joinRuns(parts: InlineRun[][], separator = "\n"): InlineRun[] {
  const out: InlineRun[] = [];
  for (const part of parts) {
    if (part.length === 0) continue;
    if (out.length) push(out, separator, {});
    for (const run of part) push(out, run.text, run);
  }
  return out;
}

/** Converte qualquer bloco em runs "achatados" (usado dentro de citações e itens de lista). */
function blockTokensToRuns(tokens: Token[] | undefined): InlineRun[] {
  const parts: InlineRun[][] = [];
  for (const token of tokens ?? []) {
    switch (token.type) {
      case "paragraph":
      case "text":
        parts.push(inlineRuns([token]));
        break;
      case "heading": {
        const runs = inlineRuns((token as Tokens.Heading).tokens).map((r) => ({ ...r, bold: true }));
        parts.push(runs);
        break;
      }
      case "list": {
        const list = token as Tokens.List;
        const start = typeof list.start === "number" ? list.start : 1;
        list.items.forEach((item, i) => {
          const marker = list.ordered ? `${start + i}. ` : "• ";
          const runs = blockTokensToRuns(item.tokens);
          parts.push([{ text: marker }, ...runs]);
        });
        break;
      }
      case "blockquote":
        parts.push(blockTokensToRuns((token as Tokens.Blockquote).tokens));
        break;
      case "code":
        parts.push([{ text: (token as Tokens.Code).text, code: true }]);
        break;
      case "space":
      case "hr":
        break;
      default:
        parts.push(inlineRuns([token]));
    }
  }
  return trimRuns(joinRuns(parts));
}

function listItems(list: Tokens.List): ListItem[] {
  return list.items.map((item) => {
    const own: Token[] = [];
    const children: InlineRun[][] = [];
    const collectNested = (nested: Tokens.List) => {
      for (const sub of nested.items) {
        const subOwn = sub.tokens.filter((t) => t.type !== "list");
        children.push(withTask(sub, blockTokensToRuns(subOwn)));
        // Níveis mais profundos são achatados no mesmo nível de sub-itens.
        for (const t of sub.tokens) if (t.type === "list") collectNested(t as Tokens.List);
      }
    };
    for (const t of item.tokens) {
      if (t.type === "list") collectNested(t as Tokens.List);
      else own.push(t);
    }
    return { runs: withTask(item, blockTokensToRuns(own)), children };
  });
}

function withTask(item: Tokens.ListItem, runs: InlineRun[]): InlineRun[] {
  if (!item.task) return runs;
  const text = plainText(runs);
  if (text.startsWith("[x] ") || text.startsWith("[ ] ")) return runs;
  return [{ text: item.checked ? "[x] " : "[ ] " }, ...runs];
}

function tableCells(cells: Tokens.TableCell[]): InlineRun[][] {
  return cells.map((cell) => inlineRuns(cell.tokens));
}

const SIGNATURE_HEADING = /assinatura/i;
const SIGNATURE_LINE = /^\s*[_—–-]{5,}\s*$/;

/** Converte Markdown no modelo de blocos interno. */
export function parseMarkdown(markdown: string): Block[] {
  const tokens = marked.lexer(markdown.replace(/\r\n?/g, "\n"), { gfm: true });
  const blocks: Block[] = [];
  let signatureLevel: number | null = null;
  let pendingSignatureLine = false;

  const addSignature = (sig: Signature) => {
    const last = blocks[blocks.length - 1];
    if (last && last.type === "signatures") last.items.push(sig);
    else blocks.push({ type: "signatures", items: [sig] });
  };
  const flushPendingSignature = () => {
    if (pendingSignatureLine) addSignature({ name: "", details: [] });
    pendingSignatureLine = false;
  };

  for (const token of tokens) {
    if (token.type === "space") continue;

    if (token.type === "heading") {
      flushPendingSignature();
      const heading = token as Tokens.Heading;
      const level = Math.min(Math.max(heading.depth, 1), 6) as HeadingLevel;
      const runs = inlineRuns(heading.tokens);
      if (signatureLevel !== null && level <= signatureLevel) signatureLevel = null;
      if (SIGNATURE_HEADING.test(plainText(runs))) signatureLevel = level;
      blocks.push({ type: "heading", level, runs });
      continue;
    }

    if (signatureLevel !== null) {
      if (token.type === "hr") {
        flushPendingSignature();
        pendingSignatureLine = true;
        continue;
      }
      if (token.type === "paragraph") {
        const runs = inlineRuns((token as Tokens.Paragraph).tokens);
        const lines = plainText(runs)
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        const startsWithLine = lines.length > 0 && SIGNATURE_LINE.test(lines[0]);
        if (pendingSignatureLine || startsWithLine) {
          pendingSignatureLine = false;
          // Um parágrafo pode conter várias assinaturas seguidas (linha, nome, linha, nome…).
          let current: Signature | null = startsWithLine ? null : { name: "", details: [] };
          const finished: Signature[] = [];
          for (const line of lines) {
            if (SIGNATURE_LINE.test(line)) {
              if (current) finished.push(current);
              current = { name: "", details: [] };
            } else if (current) {
              if (!current.name) current.name = line;
              else current.details.push(line);
            }
          }
          if (current) finished.push(current);
          finished.forEach(addSignature);
          continue;
        }
      }
      flushPendingSignature();
    }

    switch (token.type) {
      case "paragraph": {
        const runs = inlineRuns((token as Tokens.Paragraph).tokens);
        if (runs.length) blocks.push({ type: "paragraph", runs });
        break;
      }
      case "text": {
        const runs = inlineRuns([token]);
        if (runs.length) blocks.push({ type: "paragraph", runs });
        break;
      }
      case "list": {
        const list = token as Tokens.List;
        blocks.push({
          type: "list",
          ordered: list.ordered,
          start: typeof list.start === "number" ? list.start : 1,
          items: listItems(list),
        });
        break;
      }
      case "table": {
        const table = token as Tokens.Table;
        const width = table.header.length;
        const rows = table.rows.map((row) => {
          const cells = tableCells(row).slice(0, width);
          while (cells.length < width) cells.push([]);
          return cells;
        });
        blocks.push({ type: "table", header: tableCells(table.header), rows, align: table.align });
        break;
      }
      case "blockquote": {
        const runs = blockTokensToRuns((token as Tokens.Blockquote).tokens);
        if (runs.length) blocks.push({ type: "blockquote", runs });
        break;
      }
      case "code":
        blocks.push({ type: "code", text: (token as Tokens.Code).text });
        break;
      case "hr":
        blocks.push({ type: "hr" });
        break;
      case "html": {
        const text = decodeEntities(stripTags((token as Tokens.HTML).text)).trim();
        if (text) blocks.push({ type: "paragraph", runs: [{ text }] });
        break;
      }
      default: {
        const runs = inlineRuns([token]);
        if (runs.length) blocks.push({ type: "paragraph", runs });
      }
    }
  }
  flushPendingSignature();
  return blocks;
}
