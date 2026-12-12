import { z } from "zod";
import { apiRoute, page, pagination, parseWith, readJson } from "@/lib/api/http";
import { taskJson } from "@/lib/api/serialize";
import { createTask, listTasks } from "@/lib/core/tasks";

/** GET /api/v1/tasks?status=&open=true&overdue=true&meeting_id= */
export const GET = apiRoute({ scope: "read", action: "tasks.list" }, async (ctx, req) => {
  const url = new URL(req.url);
  const { limit, offset } = pagination(url, 50);
  const r = await listTasks(ctx.sb, {
    status: url.searchParams.get("status"),
    open: url.searchParams.get("open") === "true",
    overdue: url.searchParams.get("overdue") === "true",
    meetingId: url.searchParams.get("meeting_id"),
    limit,
    offset,
  });
  return page(r.items.map(taskJson), r.total, limit, offset);
});

const createSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    meeting_id: z.string().uuid().nullable().optional(),
    assignee: z.string().trim().max(120).optional(),
    due_at: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

/** POST /api/v1/tasks — cria uma tarefa (confirmada), ligada ou não a uma conversa. */
export const POST = apiRoute({ scope: "write", action: "tasks.create", idempotent: true }, async (ctx, req) => {
  const b = parseWith(createSchema, await readJson(req));
  const t = await createTask(ctx.sb, { title: b.title, meetingId: b.meeting_id, assigneeName: b.assignee, dueAt: b.due_at });
  return { data: taskJson(t) };
});
