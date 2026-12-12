export type ExportFormat = "pdf" | "docx" | "md";

export type ExportLogo = {
  data: Uint8Array;
  mime: "image/png" | "image/jpeg";
};

export type ExportOptions = {
  /** Título do documento (metadados e nome do arquivo). */
  title: string;
  /** Texto exibido no cabeçalho de todas as páginas. */
  header?: string | null;
  /** Texto exibido no rodapé, à esquerda da paginação. */
  footer?: string | null;
  /** Logo exibido no cabeçalho de todas as páginas. */
  logo?: ExportLogo | null;
  /** Marca d'água diagonal, ex.: "RASCUNHO" ou "TESTE". */
  watermark?: string | null;
  meta?: { author?: string; subject?: string };
  generatedAt?: Date;
};

export type ExportResult = {
  body: Uint8Array | string;
  contentType: string;
  extension: ExportFormat;
};

/** Cores da marca (hex sem "#", usadas tanto pelo PDF quanto pelo DOCX). */
export const BRAND = {
  heading: "143D32",
  text: "202421",
  muted: "8B938D",
  tableHeaderFill: "F7F8F5",
  border: "C9CFCA",
  quoteFill: "F7F8F5",
  codeFill: "EEF1EC",
} as const;
