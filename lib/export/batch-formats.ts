import type { TranscriptExportFormat } from "@/lib/transcript/formats";

/** Formatos e limite da exportação em lote (sem dependências, pode ir para o navegador). */
export const BATCH_FORMATS = ["txt", "md", "json", "csv", "srt", "vtt"] as const satisfies readonly TranscriptExportFormat[];
export const BATCH_LIMIT = 50;
