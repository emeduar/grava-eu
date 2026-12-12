import { apiRoute, ApiError } from "@/lib/api/http";
import { getMeeting, getSummary } from "@/lib/core/meetings";

/** GET /api/v1/meetings/{id}/summary — análise da IA (resumos, decisões, riscos...) com evidências. */
export const GET = apiRoute<{ id: string }>({ scope: "read", action: "meetings.summary" }, async (ctx, _req, { id }) => {
  await getMeeting(ctx.sb, ctx.userId, id);
  const s = await getSummary(ctx.sb, id);
  if (!s) throw new ApiError(404, "not_ready", "O resumo ainda não foi gerado.");
  return {
    data: {
      meeting_id: id,
      version: s.version,
      provider: s.provider,
      model: s.model,
      is_test: s.isTest,
      template: s.template,
      needs_review: s.needsReview,
      warnings: s.warnings,
      created_at: s.createdAt,
      content: s.content,
    },
  };
});
