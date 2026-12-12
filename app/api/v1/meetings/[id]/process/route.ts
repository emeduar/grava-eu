import { z } from "zod";
import { apiRoute, ApiError, parseWith } from "@/lib/api/http";
import { dbError, getMeeting } from "@/lib/core/meetings";
import { dispatchJob } from "@/lib/processing/dispatch";

const schema = z.object({ template: z.string().max(40).optional() }).strict();

/**
 * POST /api/v1/meetings/{id}/process — gera de novo resumo, ata e plano de ação
 * (por exemplo, depois de corrigir participantes ou para outro modelo de ata).
 * Etapas que falharam são tentadas de novo.
 */
export const POST = apiRoute<{ id: string }>({ scope: "write", action: "meetings.process", idempotent: true }, async (ctx, req, { id }) => {
  const text = await req.text();
  let raw: unknown = {};
  if (text.trim()) {
    try {
      raw = JSON.parse(text);
    } catch {
      throw new ApiError(400, "invalid_json", "O corpo da requisição não é um JSON válido.");
    }
  }
  const body = parseWith(schema, raw);
  await getMeeting(ctx.sb, ctx.userId, id);

  const { data: failed } = await ctx.sb.from("processing_jobs").select("id").eq("meeting_id", id).eq("status", "failed");
  if (failed?.length) {
    for (const j of failed) {
      const { error } = await ctx.sb.rpc("retry_processing_job", { p_job_id: j.id });
      if (!error) await dispatchJob(j.id);
    }
    return { data: { meeting_id: id, retried_jobs: failed.map((j) => j.id) } };
  }
  const { data: jobId, error } = await ctx.sb.rpc("request_analysis", { p_meeting: id, p_template: body.template });
  if (error) {
    if (error.message === "no_transcript") throw new ApiError(409, "no_transcript", "A conversa ainda não tem transcrição.");
    throw dbError(error);
  }
  await dispatchJob(jobId as string);
  return { data: { meeting_id: id, job_id: jobId } };
});
