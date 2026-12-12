import type { Admin } from "./admin";
import { JobError } from "./errors";
import { runExtractAudio } from "./extract-audio";
import { runSummarize } from "./summarize";
import { runTranscribe } from "./transcribe";
import { getLlmProvider } from "../lib/ai/provider";
import { getTranscriptionProvider } from "../lib/transcription";

type JobKind = "extract_audio" | "transcribe" | "summarize";

/**
 * Etapas que este worker sabe executar agora. Sem a chave de um serviço, a
 * etapa correspondente fica na fila ("aguardando") em vez de falhar, e é
 * processada assim que a chave for configurada.
 */
export function supportedKinds(env: Record<string, string | undefined> = process.env): JobKind[] {
  const kinds: JobKind[] = ["extract_audio"];
  if (getTranscriptionProvider(env)) kinds.push("transcribe");
  if (getLlmProvider(env)) kinds.push("summarize");
  return kinds;
}

type ClaimedJob = {
  id: string;
  kind: string;
  recording_id: string | null;
  meeting_id: string;
  organization_id: string;
  attempts: number;
  payload: unknown;
};

/** Pega um job da fila (o próximo, ou um específico) e marca como "em execução". */
export async function claimJob(admin: Admin, jobId?: string): Promise<ClaimedJob | null> {
  const { data, error } = await admin.rpc("claim_processing_job", { p_kinds: supportedKinds(), p_job_id: jobId });
  if (error) throw new Error(`Falha ao buscar job: ${error.message}`);
  const rows = (data ?? []) as ClaimedJob[];
  return rows[0] ?? null;
}

/** Executa um job já marcado como "em execução" e registra sucesso ou falha. */
export async function executeJob(admin: Admin, job: ClaimedJob): Promise<"succeeded" | "queued" | "failed"> {
  try {
    let result: Record<string, unknown>;
    switch (job.kind) {
      case "extract_audio":
        result = await runExtractAudio(admin, job);
        break;
      case "transcribe":
        result = await runTranscribe(admin, job);
        break;
      case "summarize":
        result = await runSummarize(admin, job);
        break;
      default:
        throw new JobError("unsupported_kind", "Etapa ainda não disponível.", false);
    }
    const { error } = await admin.rpc("finish_processing_job", { p_job_id: job.id, p_result: result as never });
    if (error) throw new Error(error.message);
    return "succeeded";
  } catch (err) {
    const e =
      err instanceof JobError
        ? err
        : new JobError("unexpected", "Algo deu errado ao processar. Vamos tentar de novo.", true);
    console.error(`[worker] job ${job.id} (${job.kind}) falhou: ${e.code}`, err instanceof JobError ? "" : err);
    const { data } = await admin.rpc("fail_processing_job", {
      p_job_id: job.id,
      p_error_code: e.code,
      p_message: e.userMessage,
      p_retryable: e.retryable,
    });
    return (data as "queued" | "failed") ?? "failed";
  }
}
