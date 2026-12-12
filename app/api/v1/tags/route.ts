import { z } from "zod";
import { apiRoute, parseWith, readJson } from "@/lib/api/http";
import { createTag, listTags } from "@/lib/core/meetings";

/** GET /api/v1/tags — suas etiquetas, com a quantidade de conversas. */
export const GET = apiRoute({ scope: "read", action: "tags.list" }, async (ctx) => {
  const tags = await listTags(ctx.sb, ctx.userId);
  return { data: tags.map((t) => ({ id: t.id, name: t.name, meetings: t.count })) };
});

const schema = z.object({ name: z.string().trim().min(1).max(40) }).strict();

/** POST /api/v1/tags */
export const POST = apiRoute({ scope: "write", action: "tags.create", idempotent: true }, async (ctx, req) => {
  const b = parseWith(schema, await readJson(req));
  const id = await createTag(ctx.sb, ctx.organizationId, b.name);
  return { data: { id, name: b.name } };
});
