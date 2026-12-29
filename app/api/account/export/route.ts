import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { data: profile, error: profileError } = await supabase.from("profiles").select("id,email,full_name,display_name,phone,company,job_title,city,timezone,created_at").eq("id", user.id).maybeSingle();
  const { data: meetings, error: meetingsError } = await supabase.from("meetings").select("id,title,source,status,started_at,duration_seconds,created_at,updated_at,deleted_at").eq("owner_id", user.id).order("created_at");
  const { data: recordings, error: recordingsError } = await supabase.from("recordings").select("id,meeting_id,kind,status,source,storage_path,audio_path,audio_deleted_at,original_filename,mime_type,size_bytes,duration_seconds,recorded_at,imported_at,created_at,deleted_at").eq("owner_id", user.id).order("created_at");
  const { data: preferences, error: preferencesError } = await supabase.from("user_preferences").select("preferences,created_at,updated_at").eq("user_id", user.id).maybeSingle();
  const { data: tasks, error: tasksError } = await supabase.from("action_items").select("*").or(`created_by.eq.${user.id},assignee_id.eq.${user.id}`).order("created_at");
  const { data: notes, error: notesError } = await supabase.from("notes").select("*").eq("author_id", user.id).order("created_at");
  const [participants, folders, tags, links, consents, audit, members, keys] = await Promise.all([
    supabase.from("participants").select("*").eq("owner_id", user.id),
    supabase.from("folders").select("*").eq("owner_id", user.id),
    supabase.from("tags").select("*").eq("owner_id", user.id),
    supabase.from("share_links").select("*").eq("created_by", user.id),
    supabase.from("recording_consents").select("*").eq("user_id", user.id),
    supabase.from("audit_logs").select("*").eq("user_id", user.id).order("created_at"),
    supabase.from("organization_members").select("organization_id,role,created_at").eq("user_id", user.id),
    supabase.from("api_keys").select("id,name,prefix,scopes,expires_at,revoked_at,created_at").eq("user_id", user.id),
  ]);
  const errors = [profileError, meetingsError, recordingsError, preferencesError, tasksError, notesError, participants.error, folders.error, tags.error, links.error, consents.error, audit.error, members.error, keys.error].filter(Boolean);
  if (errors.length) return Response.json({ error: "Não foi possível preparar a exportação. Tente novamente." }, { status: 503, headers: { "Cache-Control": "no-store" } });

  const meetingIds = (meetings ?? []).map((m) => m.id);
  const [transcripts, minutes, segments, speakers, meetingTags] = meetingIds.length ? await Promise.all([
    supabase.from("transcripts").select("*").in("meeting_id", meetingIds),
    supabase.from("meeting_minutes").select("*").in("meeting_id", meetingIds),
    supabase.from("transcript_segments").select("*").in("meeting_id", meetingIds),
    supabase.from("meeting_speakers").select("*").in("meeting_id", meetingIds),
    supabase.from("meeting_tags").select("*").in("meeting_id", meetingIds),
  ]) : [
    { data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null },
  ];
  if (transcripts.error || minutes.error || segments.error || speakers.error || meetingTags.error) return Response.json({ error: "Não foi possível preparar a exportação. Tente novamente." }, { status: 503, headers: { "Cache-Control": "no-store" } });

  const bucket = supabase.storage.from("recordings");
  const audio = await Promise.all((recordings ?? []).map(async (recording) => {
    if (recording.audio_deleted_at) return { recordingId: recording.id, urls: [] as string[] };
    const paths = [...new Set([recording.storage_path, recording.audio_path].filter((p): p is string => Boolean(p)))];
    const urls = await Promise.all(paths.map(async (path) => {
      const { data } = await bucket.createSignedUrl(path, 60 * 60, { download: true });
      return data?.signedUrl ?? null;
    }));
    return { recordingId: recording.id, urls: urls.filter((url): url is string => Boolean(url)) };
  }));
  const body = {
    exportedAt: new Date().toISOString(),
    audioLinksExpireAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    profile,
    preferences,
    organizationMemberships: members.data,
    meetings,
    recordings: (recordings ?? []).map((r) => ({ id: r.id, meeting_id: r.meeting_id, kind: r.kind, status: r.status, source: r.source, original_filename: r.original_filename, mime_type: r.mime_type, size_bytes: r.size_bytes, duration_seconds: r.duration_seconds, recorded_at: r.recorded_at, imported_at: r.imported_at, created_at: r.created_at, deleted_at: r.deleted_at, audio_deleted_at: r.audio_deleted_at })),
    audio,
    transcripts: transcripts.data,
    transcriptSegments: segments.data,
    speakers: speakers.data,
    minutes: minutes.data,
    meetingTags: meetingTags.data,
    tasks,
    notes,
    participants: participants.data,
    folders: folders.data,
    tags: tags.data,
    shareLinks: links.data,
    recordingConsents: consents.data,
    auditHistory: audit.data,
    apiKeys: keys.data,
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="grava-eu-dados-${user.id}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
