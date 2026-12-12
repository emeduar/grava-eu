import { z } from "zod";
import { apiRoute, parseWith, readJson } from "@/lib/api/http";
import { createFolder, listFolders } from "@/lib/core/meetings";

/** GET /api/v1/folders — pastas e subpastas, com a quantidade de conversas. */
export const GET = apiRoute({ scope: "read", action: "folders.list" }, async (ctx) => {
  const folders = await listFolders(ctx.sb, ctx.userId);
  return { data: folders.map((f) => ({ id: f.id, name: f.name, parent_id: f.parentId, meetings: f.count })) };
});

const schema = z.object({ name: z.string().trim().min(1).max(80), parent_id: z.string().uuid().nullable().optional() }).strict();

/** POST /api/v1/folders */
export const POST = apiRoute({ scope: "write", action: "folders.create", idempotent: true }, async (ctx, req) => {
  const b = parseWith(schema, await readJson(req));
  const id = await createFolder(ctx.sb, ctx.organizationId, b.name, b.parent_id ?? null);
  return { data: { id, name: b.name, parent_id: b.parent_id ?? null } };
});
