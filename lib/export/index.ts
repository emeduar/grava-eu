import { markdownToDocx } from "./docx";
import { markdownToMarkdownFile } from "./markdown";
import { markdownToPdf } from "./pdf";
import type { ExportFormat, ExportOptions, ExportResult } from "./types";

export type { ExportFormat, ExportLogo, ExportOptions, ExportResult } from "./types";
export { markdownToDocx } from "./docx";
export { markdownToMarkdownFile } from "./markdown";
export { markdownToPdf } from "./pdf";
export { parseMarkdown } from "./markdown-ast";

export const CONTENT_TYPES: Record<ExportFormat, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  md: "text/markdown; charset=utf-8",
};

export async function exportDocument(format: ExportFormat, md: string, opts: ExportOptions): Promise<ExportResult> {
  switch (format) {
    case "pdf":
      return { body: await markdownToPdf(md, opts), contentType: CONTENT_TYPES.pdf, extension: "pdf" };
    case "docx":
      return { body: await markdownToDocx(md, opts), contentType: CONTENT_TYPES.docx, extension: "docx" };
    case "md":
      return { body: markdownToMarkdownFile(md, opts), contentType: CONTENT_TYPES.md, extension: "md" };
    default: {
      const never: never = format;
      throw new Error(`Formato de exportação não suportado: ${String(never)}`);
    }
  }
}

/**
 * Nome de arquivo ASCII seguro: acentos removidos (ç→c, ã→a), minúsculas,
 * separadores viram "-", no máximo 80 caracteres (incluindo a extensão).
 */
export function safeFilename(title: string, ext: string): string {
  const extension = ext.replace(/^\.+/, "").replace(/[^a-z0-9]/gi, "").toLowerCase();
  const suffix = extension ? `.${extension}` : "";
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/º/g, "o")
    .replace(/ª/g, "a")
    .replace(/ß/g, "ss")
    .replace(/[æÆ]/g, "ae")
    .replace(/[øØ]/g, "o")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const max = 80 - suffix.length;
  const cut = slug.slice(0, max).replace(/-+$/g, "");
  return `${cut || "documento"}${suffix}`;
}

/** Cabeçalho Content-Disposition com fallback ASCII e `filename*` UTF-8 (RFC 5987/6266). */
export function contentDisposition(filename: string, disposition: "attachment" | "inline" = "attachment"): string {
  const ascii =
    filename
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\x20-\x7e]/g, "_")
      .replace(/["\\]/g, "_")
      .replace(/[\r\n]/g, "") || "download";
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
