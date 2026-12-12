import type { Admin } from "./admin";
import { JobError } from "./errors";
import { runExtractAudio } from "./extract-audio";

export const SUPPORTED_KINDS = ["extract_audio"] as const;

type ClaimedJob = { id: string; kind: string; recording_id: string | null; organization_id: string; attempts: number };

/** Pega um job da fila (o próximo, ou um específico) e marca como "em execução". */
export async function claimJob(admin: Admin, jobId?: string): Promise<ClaimedJob | null> {
  const { data, error } = await admin.rpc("claim_processing_job", { p_kinds: [...SUPPORTED_KINDS], p_job_id: jobId });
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
