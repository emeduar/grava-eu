import "server-only";
import type { CurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type MeetingNote = { id: string; kind: "note" | "bookmark"; offsetSeconds: number; body: string | null };
export type MeetingJob = {
  id: string;
  kind: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  updatedAt: string;
};

export type MeetingDetail = {
  id: string;
  title: string;
  source: string;
  status: string;
  startedAt: string | null;
  createdAt: string;
  durationSeconds: number | null;
  isOwner: boolean;
  recording: {
    id: string;
    kind: string;
    status: string;
    source: string;
    originalFilename: string | null;
    mimeType: string;
    sizeBytes: number;
    durationSeconds: number | null;
    sha256: string | null;
    verified: boolean | null;
    recordedAt: string | null;
    importedAt: string;
    deviceLabel: string | null;
    peaks: number[] | null;
    audioReady: boolean;
    audioDeletedAt: string | null;
    audioExpiresAt: string | null;
  } | null;
  audioUrl: string | null;
  /** Muda só quando o arquivo tocado muda (original → áudio preparado). */
  audioKey: string | null;
  downloadUrl: string | null;
  notes: MeetingNote[];
  jobs: MeetingJob[];
  /** Onde foi gravada (só para o dono; tabela protegida por RLS). */
  location: { lat: number; lng: number; accuracy: number | null; label: string | null; city: string | null } | null;
};

const URL_TTL = 60 * 60;

/** Detalhe da conversa. RLS garante que só o dono (ou admin/gestor) enxergue. */
export async function getMeetingDetail(user: CurrentUser, id: string): Promise<MeetingDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data: m } = await supabase
    .from("meetings")
    .select("id, title, source, status, started_at, created_at, duration_seconds, owner_id")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!m) return null;

  const isOwner = m.owner_id === user.id;
  const [{ data: recs }, { data: notes }, { data: jobs }, { data: loc }] = await Promise.all([
    supabase.from("recordings").select("*").eq("meeting_id", id).is("deleted_at", null).order("created_at").limit(1),
    supabase.from("notes").select("id, kind, offset_seconds, body").eq("meeting_id", id).order("offset_seconds"),
    supabase
      .from("processing_jobs")
      .select("id, kind, status, attempts, max_attempts, last_error, updated_at")
      .eq("meeting_id", id)
      .order("created_at"),
    isOwner
      ? supabase.from("meeting_locations").select("lat, lng, accuracy_m, label, city").eq("meeting_id", id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const r = recs?.[0] ?? null;

  let retentionDays: number | null = 30;
  if (user.organizationId) {
    const { data: subscription } = await supabase.from("subscriptions").select("plans (audio_retention_days)").eq("organization_id", user.organizationId).maybeSingle();
    if (subscription?.plans) retentionDays = subscription.plans.audio_retention_days;
  }
  const audioExpiresAt = r && retentionDays !== null
    ? new Date(new Date(r.imported_at).getTime() + retentionDays * 86_400_000).toISOString()
    : null;
  const audioExpired = Boolean(r?.audio_deleted_at || (audioExpiresAt && Date.parse(audioExpiresAt) <= Date.now()));

  let audioUrl: string | null = null;
  let audioKey: string | null = null;
  let downloadUrl: string | null = null;
  if (r && r.status !== "uploading" && !audioExpired) {
    const playable = r.audio_path ?? r.storage_path;
    audioKey = playable;
    const bucket = supabase.storage.from("recordings");
    const [play, dl] = await Promise.all([
      bucket.createSignedUrl(playable, URL_TTL),
      bucket.createSignedUrl(r.storage_path, URL_TTL, { download: r.original_filename ?? true }),
    ]);
    audioUrl = play.data?.signedUrl ?? null;
    downloadUrl = dl.data?.signedUrl ?? null;
  }

  return {
    id: m.id,
    title: m.title,
    source: m.source,
    status: m.status,
    startedAt: m.started_at,
    createdAt: m.created_at,
    durationSeconds: m.duration_seconds,
    isOwner,
    location: loc ? { lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy_m, label: loc.label, city: loc.city } : null,
    recording: r
      ? {
          id: r.id,
          kind: r.kind,
          status: r.status,
          source: r.source,
          originalFilename: r.original_filename,
          mimeType: r.mime_type,
          sizeBytes: Number(r.size_bytes),
          durationSeconds: r.duration_seconds,
          sha256: r.sha256,
          verified: r.verified_sha256,
          recordedAt: r.recorded_at,
          importedAt: r.imported_at,
          deviceLabel: r.device_label,
          peaks: Array.isArray(r.peaks) ? (r.peaks as number[]) : null,
          audioReady: Boolean(r.audio_path),
          audioDeletedAt: r.audio_deleted_at,
          audioExpiresAt,
        }
      : null,
    audioUrl,
    audioKey,
    downloadUrl,
    notes: (notes ?? []).map((n) => ({
      id: n.id,
      kind: n.kind,
      offsetSeconds: Number(n.offset_seconds),
      body: n.body,
    })),
    jobs: (jobs ?? []).map((j) => ({
      id: j.id,
      kind: j.kind,
      status: j.status,
      attempts: j.attempts,
      maxAttempts: j.max_attempts,
      lastError: j.last_error,
      updatedAt: j.updated_at,
    })),
  };
}

/** Envios de importação que pararam no meio (para retomar na central de importação). */
export async function getInterruptedUploads(user: CurrentUser) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("recordings")
    .select("id, meeting_id, original_filename, size_bytes, created_at")
    .eq("owner_id", user.id)
    .eq("status", "uploading")
    .eq("kind", "import")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(20);
  return (data ?? []).map((r) => ({
    recordingId: r.id,
    meetingId: r.meeting_id,
    filename: r.original_filename ?? "arquivo",
    sizeBytes: Number(r.size_bytes),
    createdAt: r.created_at,
  }));
}
