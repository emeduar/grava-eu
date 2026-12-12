import { apiRoute } from "@/lib/api/http";
import { getUpload } from "@/lib/core/uploads";

/** GET /api/v1/uploads/{id} — situação do envio e do processamento. */
export const GET = apiRoute<{ id: string }>({ scope: "read", action: "uploads.get" }, async (ctx, _req, { id }) => {
  return { data: await getUpload(ctx.sb, id) };
});
