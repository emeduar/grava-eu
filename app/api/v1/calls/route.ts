import { apiRoute, page, pagination } from "@/lib/api/http";
import { meetingJson } from "@/lib/api/serialize";
import { listMeetings } from "@/lib/core/meetings";

/** GET /api/v1/calls — ligações importadas (spec 29: gravação e gestão de ligações). */
export const GET = apiRoute({ scope: "read", action: "calls.list" }, async (ctx, req) => {
  const url = new URL(req.url);
  const { limit, offset } = pagination(url);
  const r = await listMeetings(ctx.sb, ctx.userId, {
    q: url.searchParams.get("q"),
    participant: url.searchParams.get("participant"),
    source: "call_import",
    limit,
    offset,
  });
  return page(r.items.map(meetingJson), r.total, limit, offset);
});
