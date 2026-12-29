import { logger, schedules, task, tasks } from "@trigger.dev/sdk";
import { createAdminClient } from "../worker/admin";
import { runHousekeeping } from "../worker/housekeeping";
import { claimJob, executeJob, supportedKinds } from "../worker/run-job";

/**
 * Tarefa no Trigger.dev (spec 30.2). As retentativas com espera crescente são
 * controladas pela fila no banco (processing_jobs), então o Trigger.dev não
 * repete por conta própria: a varredura abaixo reenvia o que voltar à fila.
 */
export const extractAudioTask = task({
  id: "extract-audio",
  machine: "small-2x",
  maxDuration: 3600,
  retry: { maxAttempts: 1 },
  queue: { concurrencyLimit: 10 },
  run: async (payload: { jobId: string }) => {
    const admin = createAdminClient();
    const job = await claimJob(admin, payload.jobId);
    if (!job) {
      logger.info("Job já processado ou em execução", { jobId: payload.jobId });
      return { skipped: true };
    }
    const status = await executeJob(admin, job);
    logger.info("Job concluído", { jobId: job.id, status });
    // Encadeia a próxima etapa (transcrever → resumir) na hora, sem esperar a varredura de 1 minuto.
    if (status === "succeeded") {
      const { data: next } = await admin
        .from("processing_jobs")
        .select("id")
        .eq("meeting_id", job.meeting_id)
        .eq("status", "queued")
        .in("kind", supportedKinds());
      for (const n of next ?? []) {
        await tasks.trigger<typeof extractAudioTask>(
          "extract-audio",
          { jobId: n.id },
          { idempotencyKey: `extract-audio:${n.id}:chain` },
        );
      }
    }
    return { status };
  },
});

/** A cada minuto: dispara jobs prontos que não foram disparados (ou voltaram após falha). */
export const sweepQueue = schedules.task({
  id: "sweep-processing-queue",
  cron: "* * * * *",
  run: async () => {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("processing_jobs")
      .select("id, attempts")
      .eq("status", "queued")
      .in("kind", supportedKinds())
      .lte("run_after", new Date().toISOString())
      .limit(50);
    if (error) throw new Error(`sweep-processing-queue: ${error.message}`);
    if (!data?.length) return { dispatched: 0 };
    await tasks.batchTrigger<typeof extractAudioTask>(
      "extract-audio",
      data.map((j) => ({
        payload: { jobId: j.id },
        options: { idempotencyKey: `extract-audio:${j.id}:${j.attempts}` },
      })),
    );
    return { dispatched: data.length };
  },
});

/** Todo dia às 3h (horário de Brasília): esvazia a lixeira vencida e limpa dados temporários da API. */
export const housekeeping = schedules.task({
  id: "housekeeping",
  cron: { pattern: "0 3 * * *", timezone: "America/Sao_Paulo" },
  run: async () => {
    const result = await runHousekeeping(createAdminClient());
    logger.info("Faxina concluída", result);
    return result;
  },
});
