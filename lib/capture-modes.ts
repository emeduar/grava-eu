/**
 * Modos de gravação (fase 1: Reunião e Ideias). O modo decide o que a IA
 * entrega no fim. Novos modos (Diário, Livro, Música...) entram aqui e no
 * tipo public.capture_mode do banco.
 */
export const CAPTURE_MODES = {
  meeting: {
    label: "Reunião",
    short: "Reunião ou ligação",
    result: "Resumo, ata e tarefas",
    /** Grava outras pessoas: pede a confirmação de que foram avisadas. */
    needsConsent: true,
  },
  ideas: {
    label: "Ideias",
    short: "Ideias soltas, só você falando",
    result: "Lista de ideias organizadas por tema",
    needsConsent: false,
  },
} as const;

export type CaptureMode = keyof typeof CAPTURE_MODES;

export const CAPTURE_MODE_LIST = Object.keys(CAPTURE_MODES) as CaptureMode[];

export function parseCaptureMode(value: unknown): CaptureMode | null {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (v === "ideias") return "ideas";
  if (v === "reuniao" || v === "reunião") return "meeting";
  return (CAPTURE_MODE_LIST as string[]).includes(v) ? (v as CaptureMode) : null;
}
