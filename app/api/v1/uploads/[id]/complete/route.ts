import { apiRoute } from "@/lib/api/http";
import { completeUpload } from "@/lib/core/uploads";
import { dispatchJob } from "@/lib/processing/dispatch";

/** POST /api/v1/uploads/{id}/complete — confirma o envio e coloca na fila de processamento. */
export const POST = apiRoute<{ id: string }>({ scope: "write", action: "uploads.complete", idempotent: true }, async (ctx, _req, { id }) => {
  const r = await completeUpload(ctx.sb, id);
  if (r.jobId) await dispatchJob(r.jobId);
  return { data: { upload_id: id, meeting_id: r.meetingId, job_id: r.jobId, status: "queued" } };
});
