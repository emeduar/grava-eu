/** Textos e cores de status das conversas e etapas (puro, testável). */

export type Tone = "default" | "accent" | "warning" | "record" | "outline";

export const MEETING_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Enviando", tone: "warning" },
  recording: { label: "Gravando", tone: "record" },
  uploaded: { label: "Recebido", tone: "default" },
  queued: { label: "Aguardando transcrição", tone: "outline" },
  awaiting_quota: { label: "Aguardando cota", tone: "warning" },
  processing: { label: "Processando", tone: "default" },
  ready: { label: "Pronto", tone: "accent" },
  failed: { label: "Falhou", tone: "record" },
};

export const JOB_LABEL: Record<string, string> = {
  extract_audio: "Preparar o áudio",
  transcribe: "Transcrever",
  identify_speakers: "Identificar participantes",
  summarize: "Gerar resumo",
  generate_minutes: "Gerar ata",
  extract_tasks: "Gerar plano de ação",
};

export function jobStatusText(kind: string, status: string): string {
  if (kind === "transcribe" && status === "queued")
    return "Aguardando — a transcrição chega na próxima etapa do Grava Eu";
  switch (status) {
    case "queued":
      return "Na fila";
    case "running":
      return "Em andamento…";
    case "succeeded":
      return "Concluído";
    case "failed":
      return "Falhou";
    case "awaiting_quota":
      return "Aguardando cota do plano (o áudio está salvo)";
    case "canceled":
      return "Cancelado";
    default:
      return status;
  }
}

export function isProcessingActive(jobs: { kind: string; status: string }[]): boolean {
  return jobs.some((j) => j.kind === "extract_audio" && (j.status === "queued" || j.status === "running"));
}
