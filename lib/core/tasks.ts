import type { Database } from "@/types/database";
import { actionsForFilter, HIDDEN_ACTIONS, type HistoryFilter } from "@/lib/audit/catalog";
import { recordEvent } from "@/lib/audit/record";
import { CoreError, dbError, isUuid, type Sb } from "./meetings";

export const TASK_STATUSES = ["awaiting_confirmation", "todo", "in_progress", "waiting", "blocked", "done", "canceled"] as const;
export const OPEN_TASK_STATUSES = ["awaiting_confirmation", "todo", "in_progress", "waiting", "blocked"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export type TaskItem = {
  id: string;
  meetingId: string | null;
  meetingTitle: string | null;
  title: string;
  description: string | null;
  assigneeName: string | null;
  status: string;
  priority: string;
  dueAt: string | null;
  dueText: string | null;
  aiGenerated: boolean;
  evidence: unknown;
  createdAt: string;
  completedAt: string | null;
};

const COLUMNS =
  "id, meeting_id, title, description, assignee_name, status, priority, due_at, due_text, ai_generated, evidence, created_at, completed_at, meetings (title)";

type Row = {
  id: string;
  meeting_id: string | null;
  title: string;
  description: string | null;
  assignee_name: string | null;
  status: string;
  priority: string;
  due_at: string | null;
  due_text: string | null;
  ai_generated: boolean;
  evidence: unknown;
  created_at: string;
  completed_at: string | null;
  meetings: { title: string } | null;
};

const toTask = (t: Row): TaskItem => ({
  id: t.id,
  meetingId: t.meeting_id,
  meetingTitle: t.meetings?.title ?? null,
  title: t.title,
  description: t.description,
  assigneeName: t.assignee_name,
  status: t.status,
  priority: t.priority,
  dueAt: t.due_at,
  dueText: t.due_text,
  aiGenerated: t.ai_generated,
  evidence: t.evidence,
  createdAt: t.created_at,
  completedAt: t.completed_at,
});

export async function listTasks(
  sb: Sb,
  f: { status?: string | null; open?: boolean; meetingId?: string | null; overdue?: boolean; limit?: number; offset?: number } = {},
): Promise<{ items: TaskItem[]; total: number }> {
  const limit = Math.min(Math.max(f.limit ?? 50, 1), 200);
  const offset = Math.max(f.offset ?? 0, 0);
  let q = sb.from("action_items").select(COLUMNS, { count: "exact" });
  if (f.status) {
    if (!(TASK_STATUSES as readonly string[]).includes(f.status)) throw new CoreError("invalid", "Status inválido.");
    q = q.eq("status", f.status as TaskStatus);
  } else if (f.open) q = q.in("status", [...OPEN_TASK_STATUSES]);
  if (f.meetingId) {
    if (!isUuid(f.meetingId)) throw new CoreError("invalid", "Conversa inválida.");
    q = q.eq("meeting_id", f.meetingId);
  }
  if (f.overdue) q = q.lt("due_at", new Date().toISOString()).in("status", [...OPEN_TASK_STATUSES]);
  const { data, error, count } = await q
    .order("due_at", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw dbError(error);
  return { items: ((data ?? []) as unknown as Row[]).map(toTask), total: count ?? 0 };
}

export async function getTask(sb: Sb, id: string): Promise<TaskItem> {
  if (!isUuid(id)) throw new CoreError("not_found", "Tarefa não encontrada.");
  const { data, error } = await sb.from("action_items").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new CoreError("not_found", "Tarefa não encontrada.");
  return toTask(data as unknown as Row);
}

export async function createTask(
  sb: Sb,
  input: { meetingId?: string | null; title: string; assigneeName?: string | null; dueAt?: string | null },
): Promise<TaskItem> {
  if (input.meetingId && !isUuid(input.meetingId)) throw new CoreError("invalid", "Conversa inválida.");
  const title = input.title.trim();
  if (!title || title.length > 300) throw new CoreError("invalid", "O título precisa ter de 1 a 300 caracteres.");
  const { data, error } = await sb.rpc("create_action_item", {
    p_meeting: (input.meetingId ?? null) as string,
    p_title: title,
    p_assignee: input.assigneeName ?? undefined,
    p_due_at: input.dueAt ?? undefined,
  });
  if (error) throw dbError(error);
  const task = await getTask(sb, data as string);
  await recordEvent(sb, { action: "task.created", entityType: "action_item", entityId: task.id, metadata: { title: task.title, meeting_id: task.meetingId } });
  return task;
}

export type TaskPatch = {
  title?: string;
  description?: string | null;
  assigneeName?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueAt?: string | null;
  notes?: string | null;
};

export async function updateTask(sb: Sb, id: string, patch: TaskPatch): Promise<TaskItem> {
  if (!isUuid(id)) throw new CoreError("not_found", "Tarefa não encontrada.");
  const fields: Record<string, unknown> = {};
  if (patch.title !== undefined) fields.title = patch.title;
  if (patch.description !== undefined) fields.description = patch.description ?? "";
  if (patch.assigneeName !== undefined) fields.assignee_name = patch.assigneeName ?? "";
  if (patch.status !== undefined) fields.status = patch.status;
  if (patch.priority !== undefined) fields.priority = patch.priority;
  if (patch.dueAt !== undefined) fields.due_at = patch.dueAt;
  if (patch.notes !== undefined) fields.notes = patch.notes ?? "";
  if (!Object.keys(fields).length) return getTask(sb, id);
  const { error } = await sb.rpc("update_action_item", { p_id: id, p_fields: fields as Database["public"]["Functions"]["update_action_item"]["Args"]["p_fields"] });
  if (error) throw dbError(error);
  const task = await getTask(sb, id);
  await recordEvent(sb, {
    action: "task.updated",
    entityType: "action_item",
    entityId: id,
    metadata: { title: task.title, meeting_id: task.meetingId, fields: Object.keys(fields) },
  });
  return task;
}

// ---------------------------------------------------------------------------
// Consumo e auditoria
// ---------------------------------------------------------------------------

export async function getUsage(sb: Sb, organizationId: string) {
  const [{ data: sub }, { data: usage }] = await Promise.all([
    sb
      .from("subscriptions")
      .select("status, current_period_start, current_period_end, plans (id, name, monthly_minutes, storage_bytes, max_file_bytes, max_duration_seconds)")
      .eq("organization_id", organizationId)
      .maybeSingle(),
    sb
      .from("usage_metrics")
      .select("period_start, transcription_seconds, storage_bytes")
      .eq("organization_id", organizationId)
      .order("period_start", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const plan = sub?.plans ?? null;
  return {
    plan: plan
      ? {
          id: plan.id,
          name: plan.name,
          monthly_minutes: plan.monthly_minutes,
          storage_bytes: Number(plan.storage_bytes),
          max_file_bytes: Number(plan.max_file_bytes),
          max_duration_seconds: plan.max_duration_seconds,
        }
      : null,
    period_start: usage?.period_start ?? sub?.current_period_start ?? null,
    period_end: sub?.current_period_end ?? null,
    transcription_minutes_used: Math.ceil(Number(usage?.transcription_seconds ?? 0) / 60),
    storage_bytes_used: Number(usage?.storage_bytes ?? 0),
  };
}

export async function listAuditLogs(
  sb: Sb,
  f: {
    limit?: number;
    offset?: number;
    /** Prefixo da ação, ex.: "api." */
    action?: string | null;
    /** Só o que a própria pessoa fez (admins também veem os da organização sem isto). */
    userId?: string | null;
    /** Filtro do Histórico: alterações, exclusões ou tudo (sem ações automáticas). */
    kind?: HistoryFilter | null;
  } = {},
) {
  const limit = Math.min(Math.max(f.limit ?? 50, 1), 200);
  const offset = Math.max(f.offset ?? 0, 0);
  let q = sb
    .from("audit_logs")
    .select("id, action, entity_type, entity_id, metadata, created_at, user_id", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (f.action) q = q.like("action", `${f.action.replace(/[%_\\]/g, "\\$&")}%`);
  if (f.userId) q = q.eq("user_id", f.userId);
  if (f.kind) {
    const actions = actionsForFilter(f.kind);
    q = actions ? q.in("action", actions) : q.not("action", "in", `(${HIDDEN_ACTIONS.join(",")})`);
  }
  const { data, error, count } = await q.range(offset, offset + limit - 1);
  if (error) throw dbError(error);
  return { items: data ?? [], total: count ?? 0 };
}
