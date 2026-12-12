import { strToU8, zipSync } from "fflate";
import { formatTranscript, type ExportMeta, type ExportSegment, type TranscriptExportFormat } from "@/lib/transcript/formats";

export { BATCH_FORMATS, BATCH_LIMIT } from "./batch-formats";

/** Nome de arquivo seguro em qualquer sistema: sem acentos, barras nem caracteres reservados. */
export function safeFileName(title: string, date: string | null | undefined): string {
  const base =
    title
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[^a-zA-Z0-9 _-]+/g, " ")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 80) || "conversa";
  const day = date ? date.slice(0, 10) : "";
  return day ? `${day}_${base}` : base;
}

export type BatchItem = { meta: ExportMeta; segments: ExportSegment[] };

/**
 * Junta as transcrições num .zip (ou devolve um arquivo só, quando é uma conversa).
 * Nomes repetidos ganham sufixo (-2, -3...) para nenhum arquivo sobrescrever outro.
 */
export function buildTranscriptBundle(
  items: BatchItem[],
  format: TranscriptExportFormat,
): { body: Uint8Array; filename: string; zipped: boolean } {
  const used = new Map<string, number>();
  const files: Record<string, Uint8Array> = {};
  for (const it of items) {
    const base = safeFileName(it.meta.title, it.meta.date);
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    const name = `${n > 1 ? `${base}-${n}` : base}.${format}`;
    files[name] = strToU8(formatTranscript(format, it.segments, it.meta));
  }
  const names = Object.keys(files);
  if (names.length === 1) return { body: files[names[0]], filename: names[0], zipped: false };
  return { body: zipSync(files, { level: 6 }), filename: `grava-eu-transcricoes-${format}.zip`, zipped: true };
}
