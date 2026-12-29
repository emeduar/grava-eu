import "server-only";
import type { CurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type TaskRow = { id: string; meetingId: string | null; title: string; status: string; priority: string; dueAt: string | null; assigneeName: string | null; overdue: boolean };

export async function getOpenTasks(user: CurrentUser): Promise<TaskRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("action_items")
    .select("id, meeting_id, title, status, priority, due_at, assignee_name")
    .in("status", ["awaiting_confirmation", "todo", "in_progress", "waiting", "blocked"])
    .or(`created_by.eq.${user.id},assignee_id.eq.${user.id}`)
    .order("due_at", { ascending: true, nullsFirst: false })
    .limit(100);
  if (error) throw new Error("Falha ao carregar tarefas");
  const now = Date.now();
  return (data ?? []).map((t) => ({
    id: t.id,
    meetingId: t.meeting_id,
    title: t.title,
    status: t.status,
    priority: t.priority,
    dueAt: t.due_at,
    assigneeName: t.assignee_name,
    overdue: t.due_at ? new Date(t.due_at).getTime() < now : false,
  }));
}
