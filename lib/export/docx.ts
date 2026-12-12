import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx";
import { TextWatermark } from "docx/watermarks";
import { parseMarkdown, plainText, type Block, type InlineRun, type Signature } from "./markdown-ast";
import { BRAND, type ExportOptions } from "./types";

// A4 em twips (1 cm ≈ 567 twips), margens de 2 cm.
const PAGE = { width: 11906, height: 16838, margin: 1134 };
const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
const FONT = "Calibri";
const LANG = { value: "pt-BR" } as const;

const HEADING = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
] as const;

const thinBorder = { style: BorderStyle.SINGLE, size: 4, color: BRAND.border } as const;
const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" } as const;

type RunExtras = { color?: string; size?: number; bold?: boolean; italics?: boolean };

function textRuns(runs: InlineRun[], extras: RunExtras = {}): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  for (const run of runs) {
    run.text.split("\n").forEach((line, i) => {
      out.push(
        new TextRun({
          text: line,
          break: i > 0 ? 1 : undefined,
          bold: run.bold || extras.bold || undefined,
          italics: run.italic || extras.italics || undefined,
          strike: run.strike || undefined,
          color: extras.color,
          size: run.code ? 19 : extras.size,
          font: run.code ? "Consolas" : undefined,
          shading: run.code ? { type: ShadingType.CLEAR, color: "auto", fill: BRAND.codeFill } : undefined,
          language: LANG,
        }),
      );
    });
  }
  return out;
}

function columnWidths(header: InlineRun[][], rows: InlineRun[][][]): number[] {
  const weights = header.map((cell, i) => {
    let total = plainText(cell).length;
    for (const row of rows) total = Math.max(total, plainText(row[i] ?? []).length);
    return Math.min(Math.max(total, 6), 45);
  });
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => Math.round((w / sum) * CONTENT_WIDTH));
}

function alignment(a: "left" | "center" | "right" | null | undefined) {
  if (a === "center") return AlignmentType.CENTER;
  if (a === "right") return AlignmentType.RIGHT;
  return AlignmentType.LEFT;
}

function tableBlock(block: Extract<Block, { type: "table" }>): Table {
  const widths = columnWidths(block.header, block.rows);
  const cell = (runs: InlineRun[], i: number, isHeader: boolean) =>
    new TableCell({
      width: { size: widths[i], type: WidthType.DXA },
      shading: isHeader ? { type: ShadingType.CLEAR, color: "auto", fill: BRAND.tableHeaderFill } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [
        new Paragraph({
          alignment: alignment(block.align[i]),
          spacing: { before: 0, after: 0 },
          children: textRuns(runs, isHeader ? { bold: true, color: BRAND.heading } : {}),
        }),
      ],
    });
  return new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    borders: {
      top: thinBorder,
      bottom: thinBorder,
      left: thinBorder,
      right: thinBorder,
      insideHorizontal: thinBorder,
      insideVertical: thinBorder,
    },
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: block.header.map((c, i) => cell(c, i, true)) }),
      ...block.rows.map((row) => new TableRow({ cantSplit: true, children: row.map((c, i) => cell(c, i, false)) })),
    ],
  });
}

function signaturesBlock(block: Extract<Block, { type: "signatures" }>): Table {
  const half = Math.round(CONTENT_WIDTH / 2);
  const sigCell = (sig: Signature | null) =>
    new TableCell({
      width: { size: half, type: WidthType.DXA },
      margins: { left: 300, right: 300 },
      children: sig
        ? [
            new Paragraph({ spacing: { before: 720, after: 0 }, children: [] }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              border: { top: { style: BorderStyle.SINGLE, size: 6, color: BRAND.text, space: 4 } },
              spacing: { after: 0 },
              children: [new TextRun({ text: sig.name || " ", bold: true, language: LANG })],
            }),
            ...sig.details.map(
              (d) =>
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 0 },
                  children: [new TextRun({ text: d, color: BRAND.muted, size: 18, language: LANG })],
                }),
            ),
          ]
        : [new Paragraph({ children: [] })],
    });
  const rows: TableRow[] = [];
  for (let i = 0; i < block.items.length; i += 2) {
    rows.push(new TableRow({ cantSplit: true, children: [sigCell(block.items[i]), sigCell(block.items[i + 1] ?? null)] }));
  }
  return new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    columnWidths: [half, CONTENT_WIDTH - half],
    borders: {
      top: noBorder,
      bottom: noBorder,
      left: noBorder,
      right: noBorder,
      insideHorizontal: noBorder,
      insideVertical: noBorder,
    },
    rows,
  });
}

function blockToDocx(block: Block, listInstance: () => number): (Paragraph | Table)[] {
  switch (block.type) {
    case "heading":
      return [new Paragraph({ heading: HEADING[block.level - 1], children: textRuns(block.runs) })];
    case "paragraph":
      return [new Paragraph({ children: textRuns(block.runs) })];
    case "list": {
      const instance = listInstance();
      const out: Paragraph[] = [];
      for (const item of block.items) {
        out.push(
          new Paragraph({
            children: textRuns(item.runs),
            spacing: { after: 40 },
            ...(block.ordered
              ? { numbering: { reference: "ata-ordered", level: 0, instance } }
              : { numbering: { reference: "ata-bullet", level: 0 } }),
          }),
        );
        for (const child of item.children) {
          out.push(
            new Paragraph({
              children: textRuns(child),
              spacing: { after: 40 },
              numbering: { reference: "ata-bullet", level: 1 },
            }),
          );
        }
      }
      // Espaço após a lista.
      if (out.length) out.push(new Paragraph({ spacing: { after: 0 }, children: [] }));
      return out;
    }
    case "table":
      return [tableBlock(block), new Paragraph({ children: [] })];
    case "blockquote":
      return [
        new Paragraph({
          children: textRuns(block.runs, { color: BRAND.heading }),
          indent: { left: 200 },
          border: { left: { style: BorderStyle.SINGLE, size: 24, color: BRAND.heading, space: 8 } },
          shading: { type: ShadingType.CLEAR, color: "auto", fill: BRAND.quoteFill },
          spacing: { before: 60, after: 200 },
        }),
      ];
    case "code":
      return [
        new Paragraph({
          children: textRuns([{ text: block.text, code: true }]),
          shading: { type: ShadingType.CLEAR, color: "auto", fill: BRAND.codeFill },
        }),
      ];
    case "hr":
      return [
        new Paragraph({
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: BRAND.border, space: 1 } },
          children: [],
        }),
      ];
    case "signatures":
      return [signaturesBlock(block)];
  }
}

/** Dimensões em pixels de PNG/JPEG (para preservar a proporção do logo). */
export function imageSize(data: Uint8Array): { width: number; height: number } | null {
  if (data.length > 24 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (data.length > 4 && data[0] === 0xff && data[1] === 0xd8) {
    let i = 2;
    while (i + 9 < data.length) {
      if (data[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = data[i + 1];
      const len = (data[i + 2] << 8) | data[i + 3];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: (data[i + 5] << 8) | data[i + 6], width: (data[i + 7] << 8) | data[i + 8] };
      }
      i += 2 + len;
    }
  }
  return null;
}

function headerParagraphs(opts: ExportOptions): Paragraph[] {
  const children: ParagraphChild[] = [];
  if (opts.watermark?.trim()) {
    children.push(
      new TextWatermark({ text: opts.watermark.trim(), font: FONT, bold: true, color: BRAND.heading, opacity: 0.12 }),
    );
  }
  if (opts.logo) {
    const size = imageSize(opts.logo.data) ?? { width: 1, height: 1 };
    const maxW = 140;
    const maxH = 36; // px a 96 dpi
    const scale = Math.min(maxW / size.width, maxH / size.height);
    children.push(
      new ImageRun({
        type: opts.logo.mime === "image/png" ? "png" : "jpg",
        data: opts.logo.data,
        transformation: { width: Math.round(size.width * scale), height: Math.round(size.height * scale) },
        altText: { name: "Logo", description: "Logo", title: "Logo" },
      }),
    );
  }
  const header = opts.header?.trim();
  if (header) {
    children.push(new TextRun({ children: ["\t", header], color: BRAND.muted, size: 17, language: LANG }));
  }
  if (!children.length) return [];
  return [
    new Paragraph({
      children,
      tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_WIDTH }],
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: BRAND.border, space: 4 } },
      spacing: { after: 0 },
    }),
  ];
}

function footerParagraph(opts: ExportOptions): Paragraph {
  const run = (children: (string | (typeof PageNumber)[keyof typeof PageNumber])[]) =>
    new TextRun({ children, color: BRAND.muted, size: 16, language: LANG });
  return new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_WIDTH }],
    border: { top: { style: BorderStyle.SINGLE, size: 4, color: BRAND.border, space: 4 } },
    children: [
      run([opts.footer?.trim() ?? ""]),
      run(["\tPágina ", PageNumber.CURRENT, " de ", PageNumber.TOTAL_PAGES]),
    ],
  });
}

/** Converte Markdown em DOCX (Word) e devolve os bytes. */
export async function markdownToDocx(md: string, opts: ExportOptions): Promise<Uint8Array> {
  const blocks = parseMarkdown(md);
  let instance = 0;
  const children = blocks.flatMap((b) => blockToDocx(b, () => ++instance));

  const headingStyle = (size: number, before: number, after: number) => ({
    run: { font: FONT, size, bold: true, color: BRAND.heading },
    paragraph: { spacing: { before, after }, keepNext: true, keepLines: true },
  });

  const doc = new Document({
    creator: opts.meta?.author ?? "Grava Eu",
    title: opts.title,
    subject: opts.meta?.subject ?? opts.title,
    description: opts.meta?.subject,
    lastModifiedBy: "Grava Eu",
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 21, color: BRAND.text, language: LANG },
          paragraph: { spacing: { after: 120, line: 276 } },
        },
        title: headingStyle(36, 0, 200),
        heading1: {
          run: { font: FONT, size: 34, bold: true, color: BRAND.heading },
          paragraph: {
            spacing: { before: 0, after: 240 },
            keepNext: true,
            border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: BRAND.heading, space: 4 } },
          },
        },
        heading2: headingStyle(26, 280, 120),
        heading3: headingStyle(23, 200, 80),
        heading4: headingStyle(21, 160, 60),
        heading5: headingStyle(21, 120, 40),
        heading6: headingStyle(21, 120, 40),
      },
    },
    numbering: {
      config: [
        {
          reference: "ata-bullet",
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: "•",
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 540, hanging: 270 } }, run: { color: BRAND.heading } },
            },
            {
              level: 1,
              format: LevelFormat.BULLET,
              text: "◦",
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 1080, hanging: 270 } }, run: { color: BRAND.heading } },
            },
          ],
        },
        {
          reference: "ata-ordered",
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1.",
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 540, hanging: 360 } } },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGE.width, height: PAGE.height },
            margin: { top: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin, right: PAGE.margin, header: 567, footer: 567 },
          },
        },
        headers: { default: new Header({ children: headerParagraphs(opts) }) },
        footers: { default: new Footer({ children: [footerParagraph(opts)] }) },
        children: children.length ? children : [new Paragraph({ children: [] })],
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}
