import { apiRoute, ApiError, page, pagination } from "@/lib/api/http";
import { meetingJson } from "@/lib/api/serialize";
import { listMeetings } from "@/lib/core/meetings";

/** GET /api/v1/search?q= — busca no título e na transcrição; devolve o trecho que bateu. */
export const GET = apiRoute({ scope: "read", action: "search" }, async (ctx, req) => {
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) throw new ApiError(422, "validation_error", "Envie q com ao menos 2 caracteres.");
  const { limit, offset } = pagination(url);
  const r = await listMeetings(ctx.sb, ctx.userId, { q, sort: "relevance", limit, offset });
  return page(r.items.map(meetingJson), r.total, limit, offset);
});
