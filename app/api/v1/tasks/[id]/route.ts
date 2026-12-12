import { z } from "zod";
import { apiRoute, parseWith, readJson } from "@/lib/api/http";
import { taskJson } from "@/lib/api/serialize";
import { getTask, TASK_PRIORITIES, TASK_STATUSES, updateTask } from "@/lib/core/tasks";

/** GET /api/v1/tasks/{id} */
export const GET = apiRoute<{ id: string }>({ scope: "read", action: "tasks.get" }, async (ctx, _req, { id }) => {
  return { data: taskJson(await getTask(ctx.sb, id)) };
});

const schema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().max(4000).nullable().optional(),
    assignee: z.string().trim().max(120).nullable().optional(),
    status: z.enum(TASK_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    due_at: z.string().datetime({ offset: true }).nullable().optional(),
    notes: z.string().max(4000).nullable().optional(),
  })
  .strict();

/** PATCH /api/v1/tasks/{id} — muda status, prazo, responsável... (com histórico). */
export const PATCH = apiRoute<{ id: string }>({ scope: "write", action: "tasks.update" }, async (ctx, req, { id }) => {
  const b = parseWith(schema, await readJson(req));
  const t = await updateTask(ctx.sb, id, {
    title: b.title,
    description: b.description,
    assigneeName: b.assignee,
    status: b.status,
    priority: b.priority,
    dueAt: b.due_at,
    notes: b.notes,
  });
  return { data: taskJson(t) };
});
