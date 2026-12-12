import { apiRoute, parseWith, readJson } from "@/lib/api/http";
import { registerUpload, uploadInputSchema } from "@/lib/core/uploads";

/**
 * POST /api/v1/recordings — registra uma gravação feita fora do app (ex.: um
 * gravador) para envio. Mesmo fluxo de /uploads: PUT do arquivo e /uploads/{id}/complete.
 */
export const POST = apiRoute({ scope: "write", action: "recordings.create", idempotent: true }, async (ctx, req) => {
  const body = parseWith(uploadInputSchema, await readJson(req));
  return { data: await registerUpload(ctx.sb, "recording", body) };
});
