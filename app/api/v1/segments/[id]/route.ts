import { z } from "zod";
import { apiRoute, ApiError, parseWith, readJson } from "@/lib/api/http";
import { dbError, isUuid } from "@/lib/core/meetings";

const schema = z
  .object({
    text: z.string().trim().min(1).max(20000).optional(),
    speaker_id: z.string().uuid().nullable().optional(),
  })
  .strict()
  .refine((b) => b.text !== undefined || b.speaker_id !== undefined, "Envie text e/ou speaker_id.");

/**
 * PATCH /api/v1/segments/{id} — corrige o texto de uma fala ou quem falou
 * (speaker_id de outra voz da mesma conversa; null cria uma voz nova).
 * Tudo fica no histórico e pode ser desfeito no aplicativo.
 */
export const PATCH = apiRoute<{ id: string }>({ scope: "write", action: "segments.update" }, async (ctx, req, { id }) => {
  if (!isUuid(id)) throw new ApiError(404, "not_found", "Fala não encontrada.");
  const body = parseWith(schema, await readJson(req));
  if (body.speaker_id !== undefined) {
    const { error } = await ctx.sb.rpc("reassign_segment", { p_segment: id, p_to_speaker: body.speaker_id ?? undefined });
    if (error) throw dbError(error);
  }
  if (body.text !== undefined) {
    const { error } = await ctx.sb.rpc("edit_segment_text", { p_segment: id, p_text: body.text });
    if (error) throw dbError(error);
  }
  const { data } = await ctx.sb
    .from("transcript_segments")
    .select("id, meeting_id, start_seconds, end_seconds, speaker_id, text, edited_at")
    .eq("id", id)
    .maybeSingle();
  if (!data) throw new ApiError(404, "not_found", "Fala não encontrada.");
  return {
    data: {
      id: data.id,
      meeting_id: data.meeting_id,
      start: Number(data.start_seconds),
      end: Number(data.end_seconds),
      speaker_id: data.speaker_id,
      text: data.text,
      edited_at: data.edited_at,
    },
  };
});
