import { apiRoute, ApiError } from "@/lib/api/http";
import { getMeeting, getTranscript } from "@/lib/core/meetings";
import { formatTranscript, TRANSCRIPT_MIME, type TranscriptExportFormat } from "@/lib/transcript/formats";

const TEXT_FORMATS = ["txt", "srt", "vtt", "md", "csv"] as const;

/** GET /api/v1/meetings/{id}/transcript?format=json|txt|srt|vtt|md|csv */
export const GET = apiRoute<{ id: string }>({ scope: "read", action: "meetings.transcript" }, async (ctx, req, { id }) => {
  const meeting = await getMeeting(ctx.sb, ctx.userId, id);
  const tr = await getTranscript(ctx.sb, id);
  if (!tr) throw new ApiError(404, "not_ready", "A conversa ainda não tem transcrição.");
  const format = new URL(req.url).searchParams.get("format") ?? "json";
  if ((TEXT_FORMATS as readonly string[]).includes(format)) {
    const body = formatTranscript(format as TranscriptExportFormat, tr.segments, {
      title: meeting.title,
      date: meeting.startedAt ?? meeting.createdAt,
      durationSeconds: meeting.durationSeconds,
    });
    return new Response(body, { headers: { "Content-Type": TRANSCRIPT_MIME[format as TranscriptExportFormat], "Cache-Control": "private, no-store" } });
  }
  if (format !== "json") throw new ApiError(422, "validation_error", "format deve ser json, txt, srt, vtt, md ou csv.");
  return {
    data: {
      meeting_id: id,
      transcript_id: tr.id,
      provider: tr.provider,
      model: tr.model,
      language: tr.language,
      is_test: tr.isTest,
      created_at: tr.createdAt,
      speakers: tr.speakers.map((s) => ({
        id: s.id,
        name: s.name,
        participant_id: s.participantId,
        talk_seconds: s.talkSeconds,
        turns: s.turns,
      })),
      segments: tr.segments.map((s) => ({
        id: s.id,
        start: s.start,
        end: s.end,
        speaker_id: s.speakerId,
        speaker: s.speaker,
        text: s.text,
        flags: s.flags,
      })),
    },
  };
});
