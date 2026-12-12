import "server-only";
import type { CurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type RecentMeeting = {
  id: string;
  title: string;
  source: string;
  status: string;
  startedAt: string | null;
  createdAt: string;
  durationSeconds: number | null;
};

export type UsageSummary = {
  planName: string;
  minutesUsedSeconds: number;
  minutesLimitSeconds: number;
  storageUsedBytes: number;
  storageLimitBytes: number;
};

export async function getTaskCounts(user: CurrentUser) {
  const supabase = await createClient();
  const nowIso = new Date().toISOString();
  const open = ["awaiting_confirmation", "todo", "in_progress", "waiting", "blocked"] as const;
  const [pending, overdue] = await Promise.all([
    supabase.from("action_items").select("id", { count: "exact", head: true }).in("status", open).or(`created_by.eq.${user.id},assignee_id.eq.${user.id}`),
    supabase
      .from("action_items")
      .select("id", { count: "exact", head: true })
      .in("status", open)
      .lt("due_at", nowIso)
      .or(`created_by.eq.${user.id},assignee_id.eq.${user.id}`),
  ]);
  if (pending.error || overdue.error) throw new Error("Falha ao carregar tarefas");
  return { pending: pending.count ?? 0, overdue: overdue.count ?? 0 };
}

export async function getRecentMeetings(user: CurrentUser, limit = 5): Promise<RecentMeeting[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meetings")
    .select("id, title, source, status, started_at, created_at, duration_seconds")
    .eq("owner_id", user.id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error("Falha ao carregar conversas");
  return (data ?? []).map((m) => ({
    id: m.id,
    title: m.title,
    source: m.source,
    status: m.status,
    startedAt: m.started_at,
    createdAt: m.created_at,
    durationSeconds: m.duration_seconds,
  }));
}

export async function getUsageSummary(user: CurrentUser): Promise<UsageSummary | null> {
  if (!user.organizationId) return null;
  const supabase = await createClient();
  const [{ data: sub, error: subError }, { data: usage, error: usageError }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("current_period_start, plans (name, monthly_minutes, storage_bytes)")
      .eq("organization_id", user.organizationId)
      .maybeSingle(),
    supabase
      .from("usage_metrics")
      .select("transcription_seconds, storage_bytes, period_start")
      .eq("organization_id", user.organizationId)
      .order("period_start", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (subError || usageError) throw new Error("Falha ao carregar consumo");
  if (!sub?.plans) return null;
  return {
    planName: sub.plans.name,
    minutesUsedSeconds: usage?.transcription_seconds ?? 0,
    minutesLimitSeconds: sub.plans.monthly_minutes * 60,
    storageUsedBytes: usage?.storage_bytes ?? 0,
    storageLimitBytes: sub.plans.storage_bytes,
  };
}
