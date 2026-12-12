import "server-only";

/**
 * Avisa o worker que há um job novo. Nenhuma rota da Vercel processa mídia
 * (spec 30.2): aqui só disparamos a tarefa no Trigger.dev.
 *
 * Sem TRIGGER_SECRET_KEY (ambiente local), não faz nada: o worker local
 * (`npm run worker`) busca os jobs na fila do banco sozinho. Se o disparo
 * falhar, a varredura agendada no Trigger.dev pega o job em até 1 minuto.
 */
export async function dispatchJob(jobId: string): Promise<void> {
  if (!process.env.TRIGGER_SECRET_KEY) return;
  try {
    const { tasks } = await import("@trigger.dev/sdk");
    await tasks.trigger("extract-audio", { jobId }, { idempotencyKey: `extract-audio:${jobId}:dispatch` });
  } catch (err) {
    console.error("[dispatch] falha ao disparar job", jobId, err instanceof Error ? err.message : err);
  }
}
