import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { contentDisposition, exportDocument, safeFilename, type ExportFormat } from "@/lib/export";

let logoCache: Uint8Array | null = null;
async function brandLogo(): Promise<Uint8Array | null> {
  if (logoCache) return logoCache;
  try {
    logoCache = new Uint8Array(await readFile(path.join(process.cwd(), "public", "icons", "icon-192.png")));
  } catch {
    logoCache = null;
  }
  return logoCache;
}

export function parseFormat(v: string | null): ExportFormat | null {
  return v === "pdf" || v === "docx" || v === "md" ? v : null;
}

/** Gera o arquivo (PDF, DOCX ou Markdown) e a resposta HTTP de download. */
export async function exportResponse(opts: {
  format: ExportFormat;
  markdown: string;
  title: string;
  header?: string | null;
  footer?: string | null;
  watermark?: string | null;
}): Promise<Response> {
  const logo = await brandLogo();
  const out = await exportDocument(opts.format, opts.markdown, {
    title: opts.title,
    header: opts.header ?? "Grava Eu",
    footer: opts.footer ?? null,
    watermark: opts.watermark ?? null,
    logo: logo ? { data: logo, mime: "image/png" } : null,
    meta: { author: "Grava Eu", subject: opts.title },
    generatedAt: new Date(),
  });
  const body = typeof out.body === "string" ? out.body : Buffer.from(out.body);
  return new Response(body, {
    headers: {
      "Content-Type": out.contentType,
      "Content-Disposition": contentDisposition(safeFilename(opts.title, out.extension)),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
