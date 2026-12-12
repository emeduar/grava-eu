import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import pdfmake from "pdfmake";
import { parseMarkdown, plainText, type Block, type InlineRun, type ListItem, type Signature } from "./markdown-ast";
import { BRAND, type ExportOptions } from "./types";

/*
 * Geração de PDF no servidor com pdfmake 0.3 (API Node: `setFonts` +
 * `createPdf(...).getBuffer()`).
 *
 * Next.js: o pdfmake/pdfkit leem arquivos de dados via `fs`/`__dirname`, então
 * o pacote não deve ser empacotado pelo bundler. Em next.config:
 *   serverExternalPackages: ["pdfmake"]
 * e, para o deploy (output file tracing não enxerga os .ttf):
 *   outputFileTracingIncludes: { "/**": ["./node_modules/pdfmake/fonts/Roboto/**"] }
 * A rota deve usar `export const runtime = "nodejs"`.
 *
 * As fontes Roboto (que acompanham o pdfmake e cobrem ç, ã, é, º…) são lidas do
 * node_modules em tempo de execução e registradas no VFS do pdfmake, de modo
 * que nenhum acesso a arquivo local/URL é permitido durante a renderização.
 */

const COLOR = {
  heading: `#${BRAND.heading}`,
  text: `#${BRAND.text}`,
  muted: `#${BRAND.muted}`,
  headerFill: `#${BRAND.tableHeaderFill}`,
  border: `#${BRAND.border}`,
  quoteFill: `#${BRAND.quoteFill}`,
  codeFill: `#${BRAND.codeFill}`,
};

const PAGE_WIDTH = 595.28; // A4
const MARGIN_X = 57; // ~2 cm
const MARGIN_TOP = 80;
const MARGIN_BOTTOM = 64;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

const FONT_FILES = {
  normal: "Roboto-Regular.ttf",
  bold: "Roboto-Medium.ttf",
  italics: "Roboto-Italic.ttf",
  bolditalics: "Roboto-MediumItalic.ttf",
} as const;

function fontDirCandidates(): string[] {
  const candidates: string[] = [];
  const override = process.env.PDF_FONTS_DIR;
  if (override) candidates.push(override);
  candidates.push(path.join(process.cwd(), "node_modules", "pdfmake", "fonts", "Roboto"));
  try {
    const req = createRequire(path.join(process.cwd(), "package.json"));
    candidates.push(path.join(path.dirname(req.resolve("pdfmake/package.json")), "fonts", "Roboto"));
  } catch {
    // ignorado: tenta os demais caminhos
  }
  return candidates;
}

let fontsReady = false;

function ensureFonts(): void {
  if (fontsReady) return;
  const dir = fontDirCandidates().find((d) => fs.existsSync(path.join(d, FONT_FILES.normal)));
  if (!dir) {
    throw new Error("Fontes Roboto do pdfmake não encontradas (node_modules/pdfmake/fonts/Roboto).");
  }
  const vfs = pdfmake.sharedVirtualfs;
  const family: Record<keyof typeof FONT_FILES, string> = { ...FONT_FILES };
  for (const [key, file] of Object.entries(FONT_FILES) as [keyof typeof FONT_FILES, string][]) {
    const vfsName = `grava-eu/${file}`;
    if (!vfs.existsSync(vfsName)) vfs.writeFileSync(vfsName, fs.readFileSync(path.join(dir, file)));
    family[key] = vfsName;
  }
  pdfmake.setFonts({ Roboto: family });
  // Nada de recursos externos: fontes vêm do VFS e imagens como data URL.
  pdfmake.setUrlAccessPolicy(() => false);
  pdfmake.setLocalAccessPolicy(() => false);
  fontsReady = true;
}

/** Roboto não tem emojis; removemos pictogramas para não gerar "tofu" (□). */
function pdfSafe(text: string): string {
  return text.replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}︎️‍⃣]/gu, "");
}

type PdfNode = Record<string, unknown> | string;

function runsToText(runs: InlineRun[], base: Record<string, unknown> = {}): PdfNode[] {
  const out: Record<string, unknown>[] = [];
  for (const run of runs) {
    const text = pdfSafe(run.text);
    if (!text) continue;
    const node: Record<string, unknown> = { text };
    if (run.bold) node.bold = true;
    if (run.italic) node.italics = true;
    if (run.strike) node.decoration = "lineThrough";
    if (run.code) {
      node.background = COLOR.codeFill;
      node.fontSize = 9;
    }
    out.push(node);
  }
  // Remove espaço inicial deixado por um emoji removido no começo do bloco.
  if (out.length && typeof out[0].text === "string") out[0].text = (out[0].text as string).replace(/^[ \t]+/, "");
  return out.length ? out.map((n) => ({ ...base, ...n })) : [""];
}

function columnWidths(header: InlineRun[][], rows: InlineRun[][][]): string[] {
  const weights = header.map((cell, i) => {
    let max = longestWord(plainText(cell)) + 2;
    let total = plainText(cell).length;
    for (const row of rows) {
      const text = plainText(row[i] ?? []);
      max = Math.max(max, longestWord(text) + 2);
      total = Math.max(total, text.length);
    }
    return Math.min(Math.max(total, max, 6), 45);
  });
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => `${((w / sum) * 100).toFixed(2)}%`);
}

function longestWord(text: string): number {
  return text.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);
}

function tableNode(block: Extract<Block, { type: "table" }>): PdfNode {
  const alignment = (i: number) => block.align[i] ?? "left";
  const header = block.header.map((cell, i) => ({
    text: runsToText(cell),
    bold: true,
    color: COLOR.heading,
    fillColor: COLOR.headerFill,
    alignment: alignment(i),
  }));
  const body = block.rows.map((row) => row.map((cell, i) => ({ text: runsToText(cell), alignment: alignment(i) })));
  return {
    table: { headerRows: 1, dontBreakRows: true, widths: columnWidths(block.header, block.rows), body: [header, ...body] },
    layout: {
      hLineWidth: () => 0.6,
      vLineWidth: () => 0.6,
      hLineColor: () => COLOR.border,
      vLineColor: () => COLOR.border,
      paddingLeft: () => 6,
      paddingRight: () => 6,
      paddingTop: () => 4,
      paddingBottom: () => 4,
    },
    fontSize: 9.5,
    margin: [0, 4, 0, 12],
  };
}

function listNode(block: Extract<Block, { type: "list" }>): PdfNode {
  const item = (it: ListItem): PdfNode => {
    const text = { text: runsToText(it.runs), margin: [0, 0, 0, 2] };
    if (!it.children.length) return text;
    return {
      stack: [text, { ul: it.children.map((c) => ({ text: runsToText(c), margin: [0, 0, 0, 2] })), margin: [0, 1, 0, 2] }],
    };
  };
  const items = block.items.map(item);
  const node: Record<string, unknown> = block.ordered
    ? { ol: items, start: block.start }
    : { ul: items };
  return { ...node, markerColor: COLOR.heading, margin: [4, 0, 0, 8] };
}

function signatureCell(sig: Signature, width: number): PdfNode {
  return {
    width,
    unbreakable: true,
    stack: [
      { canvas: [{ type: "line", x1: 8, y1: 0, x2: width - 8, y2: 0, lineWidth: 0.8, lineColor: COLOR.text }], margin: [0, 36, 0, 4] },
      { text: pdfSafe(sig.name) || " ", bold: true, alignment: "center" },
      ...sig.details.map((d) => ({ text: pdfSafe(d), alignment: "center", color: COLOR.muted, fontSize: 9 })),
    ],
  };
}

function signaturesNode(block: Extract<Block, { type: "signatures" }>): PdfNode {
  const gap = 36;
  const width = (CONTENT_WIDTH - gap) / 2;
  const rows: PdfNode[] = [];
  for (let i = 0; i < block.items.length; i += 2) {
    const pair = block.items.slice(i, i + 2);
    const columns =
      pair.length === 2
        ? pair.map((s) => signatureCell(s, width))
        : [{ width: "*", text: "" }, signatureCell(pair[0], width), { width: "*", text: "" }];
    rows.push({ columns, columnGap: pair.length === 2 ? gap : 0, unbreakable: true, margin: [0, 0, 0, 8] });
  }
  return { stack: rows, margin: [0, 0, 0, 8] };
}

function hrNode(color = COLOR.border, width = 0.6, margin = [0, 6, 0, 10]): PdfNode {
  return {
    canvas: [{ type: "line", x1: 0, y1: 0, x2: CONTENT_WIDTH, y2: 0, lineWidth: width, lineColor: color }],
    margin,
  };
}

function blockToNodes(block: Block): PdfNode[] {
  switch (block.type) {
    case "heading": {
      const style = `h${Math.min(block.level, 4)}`;
      const node = { text: runsToText(block.runs), style, headlineLevel: block.level };
      if (block.level === 1) return [node, hrNode(COLOR.heading, 1.2, [0, 2, 0, 12])];
      return [node];
    }
    case "paragraph":
      return [{ text: runsToText(block.runs), margin: [0, 0, 0, 7] }];
    case "list":
      return [listNode(block)];
    case "table":
      return [tableNode(block)];
    case "blockquote":
      return [
        {
          table: { widths: ["*"], body: [[{ text: runsToText(block.runs), color: COLOR.heading }]] },
          layout: {
            hLineWidth: () => 0,
            vLineWidth: (i: number) => (i === 0 ? 3 : 0),
            vLineColor: () => COLOR.heading,
            fillColor: () => COLOR.quoteFill,
            paddingLeft: () => 10,
            paddingRight: () => 10,
            paddingTop: () => 6,
            paddingBottom: () => 6,
          },
          margin: [0, 2, 0, 12],
        },
      ];
    case "code":
      return [
        {
          table: { widths: ["*"], body: [[{ text: block.text, fontSize: 9, preserveLeadingSpaces: true }]] },
          layout: {
            hLineWidth: () => 0,
            vLineWidth: () => 0,
            fillColor: () => COLOR.codeFill,
            paddingLeft: () => 8,
            paddingRight: () => 8,
            paddingTop: () => 6,
            paddingBottom: () => 6,
          },
          margin: [0, 2, 0, 10],
        },
      ];
    case "hr":
      return [hrNode()];
    case "signatures":
      return [signaturesNode(block)];
  }
}

function toDataUrl(logo: NonNullable<ExportOptions["logo"]>): string {
  return `data:${logo.mime};base64,${Buffer.from(logo.data).toString("base64")}`;
}

/** Converte Markdown em PDF (A4) e devolve os bytes. */
export async function markdownToPdf(md: string, opts: ExportOptions): Promise<Uint8Array> {
  ensureFonts();
  const blocks = parseMarkdown(md);
  const content = blocks.flatMap(blockToNodes);
  const headerText = opts.header?.trim() ? pdfSafe(opts.header.trim()) : "";
  const footerText = opts.footer?.trim() ? pdfSafe(opts.footer.trim()) : "";
  const hasHeader = !!headerText || !!opts.logo;

  const header = hasHeader
    ? () => ({
        margin: [MARGIN_X, 26, MARGIN_X, 0],
        stack: [
          {
            columns: [
              opts.logo ? { image: "logo", fit: [110, 30], width: 120 } : { text: "", width: 0 },
              { text: headerText, alignment: "right", color: COLOR.muted, fontSize: 8.5, margin: [0, opts.logo ? 9 : 0, 0, 0] },
            ],
          },
          hrNode(COLOR.border, 0.6, [0, 8, 0, 0]),
        ],
      })
    : undefined;

  const footer = (currentPage: number, pageCount: number) => ({
    margin: [MARGIN_X, 18, MARGIN_X, 0],
    stack: [
      hrNode(COLOR.border, 0.6, [0, 0, 0, 6]),
      {
        columns: [
          { text: footerText, color: COLOR.muted, fontSize: 8 },
          { text: `Página ${currentPage} de ${pageCount}`, alignment: "right", color: COLOR.muted, fontSize: 8, width: "auto" },
        ],
      },
    ],
  });

  const docDefinition: Record<string, unknown> = {
    pageSize: "A4",
    pageMargins: [MARGIN_X, hasHeader ? MARGIN_TOP : 57, MARGIN_X, MARGIN_BOTTOM],
    language: "pt-BR",
    info: {
      title: opts.title,
      author: opts.meta?.author ?? "Grava Eu",
      subject: opts.meta?.subject ?? opts.title,
      creator: "Grava Eu",
      producer: "Grava Eu",
      creationDate: opts.generatedAt ?? new Date(),
    },
    content,
    header,
    footer,
    images: opts.logo ? { logo: toDataUrl(opts.logo) } : undefined,
    watermark: opts.watermark?.trim()
      ? { text: pdfSafe(opts.watermark.trim()), color: COLOR.heading, opacity: 0.05, bold: true }
      : undefined,
    defaultStyle: { font: "Roboto", fontSize: 10, lineHeight: 1.3, color: COLOR.text },
    styles: {
      h1: { fontSize: 17, bold: true, color: COLOR.heading, margin: [0, 0, 0, 2] },
      h2: { fontSize: 12.5, bold: true, color: COLOR.heading, margin: [0, 12, 0, 6] },
      h3: { fontSize: 11, bold: true, color: COLOR.heading, margin: [0, 8, 0, 4] },
      h4: { fontSize: 10, bold: true, color: COLOR.heading, margin: [0, 6, 0, 3] },
    },
    // Evita título "órfão" no fim da página.
    pageBreakBefore: (
      node: { headlineLevel?: number; startPosition?: { verticalRatio?: number } },
      ctx: { getFollowingNodesOnPage?: () => unknown[] },
    ) => {
      if (!node.headlineLevel) return false;
      const following = ctx.getFollowingNodesOnPage?.() ?? [];
      return following.length === 0 || (node.startPosition?.verticalRatio ?? 0) > 0.9;
    },
  };

  const buffer = await pdfmake.createPdf(docDefinition).getBuffer();
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}
