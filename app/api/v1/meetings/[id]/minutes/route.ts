import { apiRoute, ApiError } from "@/lib/api/http";
import { getMeeting, getMinutes } from "@/lib/core/meetings";
import { exportResponse } from "@/lib/export/meeting-export";

/** GET /api/v1/meetings/{id}/minutes?format=json|md|pdf|docx&version=N */
export const GET = apiRoute<{ id: string }>({ scope: "read", action: "meetings.minutes" }, async (ctx, req, { id }) => {
  const url = new URL(req.url);
  const meeting = await getMeeting(ctx.sb, ctx.userId, id);
  const version = Number(url.searchParams.get("version")) || undefined;
  const m = await getMinutes(ctx.sb, id, version);
  if (!m || !m.markdown) throw new ApiError(404, "not_ready", "A ata ainda não foi gerada (ou a versão não existe).");
  const format = url.searchParams.get("format") ?? "json";
  if (format === "md" || format === "pdf" || format === "docx") {
    const approved = m.approvedVersion === m.version;
    return exportResponse({
      format,
      markdown: m.markdown,
      title: `Ata ${m.number.replace("/", "-")} - ${meeting.title}`,
      watermark: m.isTest ? "TESTE" : approved ? null : "RASCUNHO",
    });
  }
  if (format !== "json") throw new ApiError(422, "validation_error", "format deve ser json, md, pdf ou docx.");
  return {
    data: {
      meeting_id: id,
      number: m.number,
      template: m.template,
      status: m.status,
      version: m.version,
      current_version: m.currentVersion,
      approved_version: m.approvedVersion,
      approved_at: m.approvedAt,
      needs_review: m.needsReview,
      is_test: m.isTest,
      markdown: m.markdown,
    },
  };
});
