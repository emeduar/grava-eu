import { z } from "zod";
import { apiRoute, ApiError, parseWith, readJson } from "@/lib/api/http";
import { dbError, isUuid } from "@/lib/core/meetings";

const schema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    company: z.string().trim().max(120).nullable().optional(),
    role: z.string().trim().max(120).nullable().optional(),
    email: z.union([z.literal(""), z.string().trim().email().max(254)]).nullable().optional(),
  })
  .strict();

/**
 * PATCH /api/v1/participants/{id} — corrige o cadastro de um participante
 * (nome, empresa, cargo, e-mail). Para dizer quem é uma voz numa conversa,
 * use a ferramenta identify_participant do MCP ou a tela "Quem está falando?".
 */
export const PATCH = apiRoute<{ id: string }>({ scope: "write", action: "participants.update" }, async (ctx, req, { id }) => {
  if (!isUuid(id)) throw new ApiError(404, "not_found", "Participante não encontrado.");
  const body = parseWith(schema, await readJson(req));
  const row: { name?: string; company?: string | null; role_title?: string | null; email?: string | null } = {};
  if (body.name !== undefined) row.name = body.name;
  if (body.company !== undefined) row.company = body.company || null;
  if (body.role !== undefined) row.role_title = body.role || null;
  if (body.email !== undefined) row.email = body.email ? body.email.toLowerCase() : null;
  const { data, error } = await ctx.sb
    .from("participants")
    .update(row)
    .eq("id", id)
    .select("id, name, company, role_title, email, updated_at")
    .maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new ApiError(404, "not_found", "Participante não encontrado ou não é seu.");
  return { data: { id: data.id, name: data.name, company: data.company, role: data.role_title, email: data.email, updated_at: data.updated_at } };
});
