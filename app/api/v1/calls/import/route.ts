import { apiRoute, parseWith, readJson } from "@/lib/api/http";
import { registerUpload, uploadInputSchema } from "@/lib/core/uploads";

/** POST /api/v1/calls/import — importa uma ligação gravada (mesmo fluxo de /uploads, origem "ligação"). */
export const POST = apiRoute({ scope: "write", action: "calls.import", idempotent: true }, async (ctx, req) => {
  const body = parseWith(uploadInputSchema, await readJson(req));
  return { data: await registerUpload(ctx.sb, "import", { ...body, source: "phone_call" }) };
});
