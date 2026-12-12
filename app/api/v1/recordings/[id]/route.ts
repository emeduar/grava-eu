import { apiRoute } from "@/lib/api/http";
import { getUpload } from "@/lib/core/uploads";

/** GET /api/v1/recordings/{id} — metadados do arquivo (origem, formato, duração, integridade). */
export const GET = apiRoute<{ id: string }>({ scope: "read", action: "recordings.get" }, async (ctx, _req, { id }) => {
  return { data: await getUpload(ctx.sb, id) };
});
