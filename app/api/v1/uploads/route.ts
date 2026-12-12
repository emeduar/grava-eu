import { apiRoute, parseWith, readJson } from "@/lib/api/http";
import { registerUpload, uploadInputSchema } from "@/lib/core/uploads";

/**
 * POST /api/v1/uploads — registra um arquivo de áudio ou vídeo para importar
 * e devolve o endereço de envio. Depois: PUT do arquivo e POST /uploads/{id}/complete.
 */
export const POST = apiRoute({ scope: "write", action: "uploads.create", idempotent: true }, async (ctx, req) => {
  const body = parseWith(uploadInputSchema, await readJson(req));
  return { data: await registerUpload(ctx.sb, "import", body) };
});
