import { apiRoute } from "@/lib/api/http";
import { getUsage } from "@/lib/core/tasks";

/** GET /api/v1/usage — plano, minutos usados no mês e armazenamento. */
export const GET = apiRoute({ scope: "read", action: "usage" }, async (ctx) => {
  return { data: { ...(await getUsage(ctx.sb, ctx.organizationId)), rate_limit: { per_minute: ctx.rate.limit, remaining: ctx.rate.remaining } } };
});
