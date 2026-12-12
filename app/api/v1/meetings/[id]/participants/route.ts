import { apiRoute } from "@/lib/api/http";
import { getMeeting, getTranscript } from "@/lib/core/meetings";

/** GET /api/v1/meetings/{id}/participants — vozes, quem é cada uma e tempo de fala. */
export const GET = apiRoute<{ id: string }>({ scope: "read", action: "meetings.participants" }, async (ctx, _req, { id }) => {
  await getMeeting(ctx.sb, ctx.userId, id);
  const tr = await getTranscript(ctx.sb, id);
  const total = tr?.speakers.reduce((a, s) => a + s.talkSeconds, 0) ?? 0;
  return {
    data: (tr?.speakers ?? []).map((s) => ({
      speaker_id: s.id,
      name: s.name,
      identified: Boolean(s.participantId),
      participant_id: s.participantId,
      company: s.company,
      role: s.roleTitle,
      talk_seconds: s.talkSeconds,
      turns: s.turns,
      talk_percent: total ? Math.round((s.talkSeconds / total) * 100) : 0,
    })),
  };
});
