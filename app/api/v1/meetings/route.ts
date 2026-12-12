import { z } from "zod";
import { apiRoute, ApiError, page, pagination, parseWith, readJson } from "@/lib/api/http";
import { meetingJson } from "@/lib/api/serialize";
import { getMeeting, importTranscript, listMeetings, MEETING_SORTS, MEETING_VIEWS } from "@/lib/core/meetings";
import { dispatchJob } from "@/lib/processing/dispatch";
import { detectImportFormat, parseTranscript, type ImportFormat } from "@/lib/transcript/formats";

/** GET /api/v1/meetings — lista com busca, filtros e paginação. */
export const GET = apiRoute({ scope: "read", action: "meetings.list" }, async (ctx, req) => {
  const url = new URL(req.url);
  const { limit, offset } = pagination(url);
  const view = url.searchParams.get("view") ?? "active";
  const sort = url.searchParams.get("sort") ?? undefined;
  if (!(MEETING_VIEWS as readonly string[]).includes(view)) throw new ApiError(422, "validation_error", `view deve ser: ${MEETING_VIEWS.join(", ")}`);
  if (sort && !(MEETING_SORTS as readonly string[]).includes(sort)) throw new ApiError(422, "validation_error", `sort deve ser: ${MEETING_SORTS.join(", ")}`);
  const r = await listMeetings(ctx.sb, ctx.userId, {
    q: url.searchParams.get("q"),
    view: view as (typeof MEETING_VIEWS)[number],
    sort: sort as (typeof MEETING_SORTS)[number] | undefined,
    folderId: url.searchParams.get("folder_id"),
    tagId: url.searchParams.get("tag_id"),
    source: url.searchParams.get("source"),
    status: url.searchParams.get("status"),
    participant: url.searchParams.get("participant"),
    from: url.searchParams.get("from"),
    to: url.searchParams.get("to"),
    limit,
    offset,
  });
  return page(r.items.map(meetingJson), r.total, limit, offset);
});

const segmentSchema = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  speaker: z.string().max(60).nullable().optional(),
  text: z.string().min(1).max(20000),
});

const createSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    started_at: z.string().datetime({ offset: true }).optional(),
    transcript: z
      .object({
        format: z.enum(["txt", "srt", "vtt", "json"]).optional(),
        content: z.string().min(1).max(5_000_000).optional(),
        segments: z.array(segmentSchema).min(1).max(20000).optional(),
        language: z.string().max(20).optional(),
      })
      .refine((t) => Boolean(t.content) !== Boolean(t.segments), "Envie transcript.content OU transcript.segments.")
      .optional(),
    analyze: z.boolean().default(true),
    template: z.string().max(40).optional(),
  })
  .strict();

/**
 * POST /api/v1/meetings — cria uma conversa a partir de uma transcrição
 * pronta (TXT, SRT, VTT, JSON ou lista de falas). Para áudio, use /uploads.
 */
export const POST = apiRoute({ scope: "write", action: "meetings.create", idempotent: true }, async (ctx, req) => {
  const body = parseWith(createSchema, await readJson(req));
  if (!body.transcript) {
    throw new ApiError(422, "validation_error", "Envie a transcrição em transcript (ou use POST /api/v1/uploads para áudio e vídeo).");
  }
  let format: ImportFormat = body.transcript.format ?? "json";
  let segments = body.transcript.segments?.map((s) => ({ ...s, speaker: s.speaker ?? null })) ?? [];
  let warnings: string[] = [];
  if (body.transcript.content) {
    format = body.transcript.format ?? detectImportFormat("", body.transcript.content) ?? "txt";
    const parsed = parseTranscript(body.transcript.content, format);
    segments = parsed.segments;
    warnings = parsed.warnings;
  }
  if (!segments.length) throw new ApiError(422, "empty_transcript", "Não encontramos falas na transcrição.", warnings);
  const r = await importTranscript(ctx.sb, {
    title: body.title,
    startedAt: body.started_at,
    format,
    language: body.transcript.language,
    segments,
    analyze: body.analyze,
    template: body.template,
  });
  if (r.jobId) await dispatchJob(r.jobId);
  const meeting = await getMeeting(ctx.sb, ctx.userId, r.meetingId);
  return { data: meetingJson(meeting), import: { segments: r.segments, speakers: r.speakers, job_id: r.jobId, warnings } };
});
