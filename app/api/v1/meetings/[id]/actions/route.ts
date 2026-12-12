import { apiRoute } from "@/lib/api/http";
import { taskJson } from "@/lib/api/serialize";
import { getMeeting } from "@/lib/core/meetings";
import { listTasks } from "@/lib/core/tasks";

/** GET /api/v1/meetings/{id}/actions — plano de ação da conversa. */
export const GET = apiRoute<{ id: string }>({ scope: "read", action: "meetings.actions" }, async (ctx, _req, { id }) => {
  await getMeeting(ctx.sb, ctx.userId, id);
  const r = await listTasks(ctx.sb, { meetingId: id, limit: 200 });
  return { data: r.items.map(taskJson) };
});
