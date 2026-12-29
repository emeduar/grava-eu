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

export function meetingStatusText(status: string, source?: string | null, recordingStatus?: string | null) {
  if (source === "transcript" && status === "queued") return { label: "Gerando documentos", tone: "outline" as const };
  if (source === "transcript" && status === "processing") return { label: "Gerando documentos", tone: "default" as const };
  if (status === "queued" && recordingStatus === "ready") return { label: "Áudio pronto", tone: "accent" as const };
  return MEETING_STATUS[status] ?? { label: status, tone: "outline" as const };
}

export const JOB_LABEL: Record<string, string> = {
  extract_audio: "Preparar o áudio",
  transcribe: "Transcrever",
  identify_speakers: "Identificar participantes",
  summarize: "Gerar resumo, ata e plano de ação",
  generate_minutes: "Gerar ata",
  extract_tasks: "Gerar plano de ação",
};

/** Serviços externos configurados (chaves presentes). */
export type ServicesReady = { transcription: boolean; ai: boolean };

export function jobStatusText(kind: string, status: string, services?: ServicesReady): string {
  if (status === "queued" && services) {
    if (kind === "transcribe" && !services.transcription)
      return "Aguardando — o serviço de transcrição ainda não foi ligado (falta a chave)";
    if (kind === "summarize" && !services.ai) return "Aguardando — a IA ainda não foi ligada (falta a chave)";
  }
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

export function isProcessingActive(jobs: { kind: string; status: string }[], services?: ServicesReady): boolean {
  return jobs.some((j) => {
    if (j.status === "running") return true;
    if (j.status !== "queued") return false;
    if (j.kind === "extract_audio") return true;
    if (j.kind === "transcribe") return services?.transcription ?? false;
    if (j.kind === "summarize") return services?.ai ?? false;
    return false;
  });
}
