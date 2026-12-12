import { apiRoute, page, pagination } from "@/lib/api/http";
import { listAuditLogs } from "@/lib/core/tasks";

/** GET /api/v1/audit-logs?action=api. — seus registros de auditoria (admins veem os da organização). */
export const GET = apiRoute({ scope: "read", action: "audit_logs.list" }, async (ctx, req) => {
  const url = new URL(req.url);
  const { limit, offset } = pagination(url, 50);
  const r = await listAuditLogs(ctx.sb, { limit, offset, action: url.searchParams.get("action") });
  return page(r.items, r.total, limit, offset);
});
