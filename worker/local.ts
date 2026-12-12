/**
 * Worker local: busca jobs na fila do banco e processa com o FFmpeg instalado
 * na máquina. Usado no desenvolvimento e como alternativa ao Trigger.dev
 * (spec 30.2: worker Node próprio com fila no Postgres).
 *
 * Uso: npm run worker            (fica rodando)
 *      npm run worker -- --once  (processa o que houver e sai)
 */
import { createAdminClient } from "./admin";
import { claimJob, executeJob } from "./run-job";

const once = process.argv.includes("--once");
const INTERVAL_MS = Number(process.env.WORKER_POLL_MS ?? 3000);
let stopping = false;
process.on("SIGINT", () => (stopping = true));
process.on("SIGTERM", () => (stopping = true));

async function main() {
  const admin = createAdminClient();
  console.log(`[worker] iniciado${once ? " (uma passada)" : ""}`);
  while (!stopping) {
    const job = await claimJob(admin).catch((e) => {
      console.error("[worker]", e.message);
      return null;
    });
    if (job) {
      const started = Date.now();
      const status = await executeJob(admin, job);
      console.log(`[worker] job ${job.id} ${job.kind} → ${status} em ${((Date.now() - started) / 1000).toFixed(1)} s`);
      continue;
    }
    if (once) break;
    await new Promise((r) => setTimeout(r, INTERVAL_MS));
  }
  console.log("[worker] encerrado");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
