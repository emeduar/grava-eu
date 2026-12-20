import "server-only";
import { describeAuditEntry, type HistoryFilter, type HistoryItem } from "@/lib/audit/catalog";
import type { CurrentUser } from "@/lib/auth/session";
import { listAuditLogs } from "@/lib/core/tasks";
import { createClient } from "@/lib/supabase/server";

export const HISTORY_PAGE_SIZE = 30;

/** O que a própria pessoa criou, alterou e excluiu, do mais novo para o mais antigo. */
export async function getHistory(
  user: CurrentUser,
  filter: HistoryFilter,
  page: number,
): Promise<{ items: HistoryItem[]; total: number; page: number; pages: number }> {
  const sb = await createClient();
  const p = Math.max(1, Math.trunc(page) || 1);
  const r = await listAuditLogs(sb, {
    userId: user.id,
    kind: filter,
    limit: HISTORY_PAGE_SIZE,
    offset: (p - 1) * HISTORY_PAGE_SIZE,
  });
  return {
    items: r.items.map(describeAuditEntry),
    total: r.total,
    page: p,
    pages: Math.max(1, Math.ceil(r.total / HISTORY_PAGE_SIZE)),
  };
}
