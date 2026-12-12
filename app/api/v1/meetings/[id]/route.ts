import { z } from "zod";
import { apiRoute, ApiError, parseWith, readJson } from "@/lib/api/http";
import { meetingJson } from "@/lib/api/serialize";
import { bulkMeetings, getMeeting, updateMeeting } from "@/lib/core/meetings";

type P = { id: string };

/** GET /api/v1/meetings/{id} */
export const GET = apiRoute<P>({ scope: "read", action: "meetings.get" }, async (ctx, _req, { id }) => {
  return { data: meetingJson(await getMeeting(ctx.sb, ctx.userId, id, { includeTrash: true })) };
});

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    is_favorite: z.boolean().optional(),
    archived: z.boolean().optional(),
    folder_id: z.string().uuid().nullable().optional(),
    tag_ids: z.array(z.string().uuid()).max(50).optional(),
    in_trash: z.literal(false).optional(),
  })
  .strict();

/** PATCH /api/v1/meetings/{id} — título, favorito, arquivada, pasta, etiquetas; in_trash:false restaura. */
export const PATCH = apiRoute<P>({ scope: "write", action: "meetings.update" }, async (ctx, req, { id }) => {
  const body = parseWith(patchSchema, await readJson(req));
  if (body.in_trash === false) {
    const n = await bulkMeetings(ctx.sb, ctx.userId, [id], { kind: "restore" });
    if (!n) throw new ApiError(404, "not_found", "Conversa não está na lixeira ou não é sua.");
  }
  await updateMeeting(ctx.sb, ctx.userId, id, {
    title: body.title,
    isFavorite: body.is_favorite,
    archived: body.archived,
    folderId: body.folder_id,
    tagIds: body.tag_ids,
  });
  return { data: meetingJson(await getMeeting(ctx.sb, ctx.userId, id)) };
});

/**
 * DELETE /api/v1/meetings/{id} — manda para a lixeira (pode restaurar por 30 dias).
 * Exclusão definitiva: ?permanent=true, só para o que já está na lixeira.
 */
export const DELETE = apiRoute<P>({ scope: "write", action: "meetings.delete" }, async (ctx, req, { id }) => {
  const permanent = new URL(req.url).searchParams.get("permanent") === "true";
  const n = await bulkMeetings(ctx.sb, ctx.userId, [id], { kind: permanent ? "purge" : "trash" });
  if (!n) {
    throw new ApiError(
      404,
      "not_found",
      permanent ? "Para excluir de vez, a conversa precisa estar na lixeira." : "Conversa não encontrada ou não é sua.",
    );
  }
  return { data: { id, in_trash: !permanent, deleted_permanently: permanent } };
});
