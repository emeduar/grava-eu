import { apiRoute, ApiError, page, pagination } from "@/lib/api/http";
import { HISTORY_FILTERS, type HistoryFilter } from "@/lib/audit/catalog";
import { listAuditLogs } from "@/lib/core/tasks";

/**
 * GET /api/v1/audit-logs?action=api.&kind=changed — seus registros de auditoria
 * (admins veem os da organização). `kind`: all | changed | deleted (o mesmo filtro da tela Histórico).
 */
export const GET = apiRoute({ scope: "read", action: "audit_logs.list" }, async (ctx, req) => {
  const url = new URL(req.url);
  const { limit, offset } = pagination(url, 50);
  const kind = url.searchParams.get("kind");
  if (kind && !(HISTORY_FILTERS as readonly string[]).includes(kind)) {
    throw new ApiError(400, "invalid", `kind deve ser ${HISTORY_FILTERS.join(", ")}.`);
  }
  const r = await listAuditLogs(ctx.sb, { limit, offset, action: url.searchParams.get("action"), kind: (kind as HistoryFilter | null) ?? null });
  return page(r.items, r.total, limit, offset);
});
