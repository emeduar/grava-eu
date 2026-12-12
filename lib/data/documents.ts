import "server-only";
import type { MeetingAnalysis } from "@/lib/ai/schema";
import type { CurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type Speaker = {
  id: string;
  label: string;
  name: string;
  colorIndex: number;
  participantId: string | null;
  company: string | null;
  roleTitle: string | null;
  email: string | null;
  isIdentified: boolean;
};

export type Segment = {
  id: string;
  start: number;
  end: number;
  speakerId: string | null;
  text: string;
  confidence: number | null;
  flags: string[];
  edited: boolean;
};

export type SpeakerChange = {
  id: number;
  action: string;
  description: string;
  oldValue: string | null;
  newValue: string | null;
  userName: string | null;
  createdAt: string;
  undoneAt: string | null;
};

export type MeetingTask = {
  id: string;
  title: string;
  description: string | null;
  assigneeName: string | null;
  status: string;
  priority: string;
  dueAt: string | null;
  dueText: string | null;
  notes: string | null;
  aiGenerated: boolean;
  evidence: { segment_id: string; start: number; end: number; text: string; speaker: string }[];
  createdAt: string;
  history: { field: string; oldValue: string | null; newValue: string | null; createdAt: string }[];
};

export type MinutesVersion = {
  version: number;
  source: string;
  note: string | null;
  createdAt: string;
  authorName: string | null;
};

export type MeetingDocuments = {
  permission: "owner" | "editor" | "viewer";
  transcript: {
    id: string;
    provider: string;
    model: string;
    language: string | null;
    isTest: boolean;
    createdAt: string;
  } | null;
  speakers: Speaker[];
  /** Vozes unificadas (não aparecem na lista, mas o histórico pode citá-las). */
  segments: Segment[];
  changes: SpeakerChange[];
  summary: {
    id: string;
    version: number;
    model: string;
    provider: string;
    isTest: boolean;
    template: string;
    content: MeetingAnalysis;
    warnings: string[];
    needsReview: boolean;
    createdAt: string;
  } | null;
  minutes: {
    id: string;
    number: string;
    template: string;
    status: "draft" | "approved";
    currentVersion: number;
    approvedVersion: number | null;
    approvedAt: string | null;
    needsReview: boolean;
    isTest: boolean;
    headerText: string | null;
    footerText: string | null;
    content: string;
    approvedContent: string | null;
    versions: MinutesVersion[];
  } | null;
  tasks: MeetingTask[];
  participants: { id: string; name: string; company: string | null; roleTitle: string | null; email: string | null }[];
  shares: { id: string; email: string; permission: "viewer" | "editor"; createdAt: string }[];
  links: {
    id: string;
    token: string;
    includeTranscript: boolean;
    expiresAt: string;
    accessCount: number;
    createdAt: string;
  }[];
};

/** Tudo o que a conversa tem da etapa 3: transcrição, participantes, IA, ata, tarefas e compartilhamento. */
export async function getMeetingDocuments(
  user: CurrentUser,
  meetingId: string,
  ownerId: string,
): Promise<MeetingDocuments> {
  const supabase = await createClient();
  const isOwner = ownerId === user.id;

  const [{ data: tr }, { data: speakers }, { data: changes }, { data: summary }, { data: minutes }, { data: tasks }] =
    await Promise.all([
      supabase
        .from("transcripts")
        .select("id, provider, model, language, is_test, created_at")
        .eq("meeting_id", meetingId)
        .eq("is_current", true)
        .maybeSingle(),
      supabase
        .from("meeting_speakers")
        .select("id, label, color_index, participant_id, merged_into, participants (name, company, role_title, email)")
        .eq("meeting_id", meetingId)
        .order("created_at"),
      supabase
        .from("speaker_changes")
        .select("id, action, description, old_value, new_value, created_at, undone_at, user_id")
        .eq("meeting_id", meetingId)
        .order("id", { ascending: false })
        .limit(100),
      supabase
        .from("summaries")
        .select("*")
        .eq("meeting_id", meetingId)
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from("meeting_minutes").select("*").eq("meeting_id", meetingId).maybeSingle(),
      supabase.from("action_items").select("*").eq("meeting_id", meetingId).order("created_at"),
    ]);

  const [{ data: segments }, { data: versions }, { data: history }, { data: participants }, shares, links] =
    await Promise.all([
      tr
        ? supabase
            .from("transcript_segments")
            .select("id, start_seconds, end_seconds, speaker_id, text, confidence, flags, edited_at")
            .eq("transcript_id", tr.id)
            .order("start_seconds")
            .order("created_at")
            .limit(5000)
        : Promise.resolve({ data: [] as never[] }),
      minutes
        ? supabase
            .from("document_versions")
            .select("version, source, note, created_at, created_by, content_md")
            .eq("minutes_id", minutes.id)
            .order("version", { ascending: false })
        : Promise.resolve({ data: [] as never[] }),
      tasks?.length
        ? supabase
            .from("task_history")
            .select("action_item_id, field, old_value, new_value, created_at")
            .in(
              "action_item_id",
              tasks.map((t) => t.id),
            )
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] as never[] }),
      supabase.from("participants").select("id, name, company, role_title, email").order("name").limit(500),
      isOwner
        ? supabase
            .from("meeting_shares")
            .select("id, email, permission, created_at")
            .eq("meeting_id", meetingId)
            .is("revoked_at", null)
            .order("created_at")
        : Promise.resolve({ data: [] as never[] }),
      isOwner
        ? supabase
            .from("share_links")
            .select("id, token, include_transcript, expires_at, access_count, created_at")
            .eq("meeting_id", meetingId)
            .is("revoked_at", null)
            .gt("expires_at", new Date().toISOString())
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] as never[] }),
    ]);

  // Nomes de quem fez alterações (perfil público mínimo)
  const userIds = [
    ...new Set([
      ...(changes ?? []).map((c) => c.user_id),
      ...(versions ?? []).map((v) => v.created_by),
    ].filter((v): v is string => Boolean(v))),
  ];
  const { data: profiles } = userIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", userIds)
    : { data: [] as { id: string; full_name: string | null }[] };
  const nameOf = (id: string | null) => (id ? (profiles?.find((p) => p.id === id)?.full_name ?? "Alguém") : null);

  let permission: MeetingDocuments["permission"] = isOwner ? "owner" : "viewer";
  if (!isOwner) {
    const { data: share } = await supabase
      .from("meeting_shares")
      .select("permission")
      .eq("meeting_id", meetingId)
      .is("revoked_at", null)
      .eq("email", (user.email ?? "").toLowerCase());
    if (share?.some((s) => s.permission === "editor")) permission = "editor";
  }

  const sp: Speaker[] = (speakers ?? [])
    .filter((s) => !s.merged_into)
    .map((s) => ({
      id: s.id,
      label: s.label,
      name: s.participants?.name ?? s.label,
      colorIndex: s.color_index,
      participantId: s.participant_id,
      company: s.participants?.company ?? null,
      roleTitle: s.participants?.role_title ?? null,
      email: s.participants?.email ?? null,
      isIdentified: Boolean(s.participant_id),
    }));

  const current = versions?.find((v) => v.version === minutes?.current_version);
  const approved = minutes?.approved_version ? versions?.find((v) => v.version === minutes.approved_version) : null;

  return {
    permission,
    transcript: tr
      ? {
          id: tr.id,
          provider: tr.provider,
          model: tr.model,
          language: tr.language,
          isTest: tr.is_test,
          createdAt: tr.created_at,
        }
      : null,
    speakers: sp,
    segments: (segments ?? []).map((s) => ({
      id: s.id,
      start: Number(s.start_seconds),
      end: Number(s.end_seconds),
      speakerId: s.speaker_id,
      text: s.text,
      confidence: s.confidence === null ? null : Number(s.confidence),
      flags: s.flags ?? [],
      edited: Boolean(s.edited_at),
    })),
    changes: (changes ?? []).map((c) => ({
      id: c.id,
      action: c.action,
      description: c.description,
      oldValue: c.old_value,
      newValue: c.new_value,
      userName: nameOf(c.user_id),
      createdAt: c.created_at,
      undoneAt: c.undone_at,
    })),
    summary: summary
      ? {
          id: summary.id,
          version: summary.version,
          model: summary.model,
          provider: summary.provider,
          isTest: summary.is_test,
          template: summary.template,
          content: summary.content as unknown as MeetingAnalysis,
          warnings: (summary.warnings as string[]) ?? [],
          needsReview: summary.needs_review,
          createdAt: summary.created_at,
        }
      : null,
    minutes: minutes
      ? {
          id: minutes.id,
          number: minutes.number,
          template: minutes.template,
          status: minutes.status,
          currentVersion: minutes.current_version,
          approvedVersion: minutes.approved_version,
          approvedAt: minutes.approved_at,
          needsReview: minutes.needs_review,
          isTest: minutes.is_test,
          headerText: minutes.header_text,
          footerText: minutes.footer_text,
          content: current?.content_md ?? "",
          approvedContent: approved?.content_md ?? null,
          versions: (versions ?? []).map((v) => ({
            version: v.version,
            source: v.source,
            note: v.note,
            createdAt: v.created_at,
            authorName: nameOf(v.created_by),
          })),
        }
      : null,
    tasks: (tasks ?? []).map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      assigneeName: t.assignee_name,
      status: t.status,
      priority: t.priority,
      dueAt: t.due_at,
      dueText: t.due_text,
      notes: t.notes,
      aiGenerated: t.ai_generated,
      evidence: (t.evidence as MeetingTask["evidence"]) ?? [],
      createdAt: t.created_at,
      history: (history ?? [])
        .filter((h) => h.action_item_id === t.id)
        .map((h) => ({ field: h.field, oldValue: h.old_value, newValue: h.new_value, createdAt: h.created_at })),
    })),
    participants: (participants ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      company: p.company,
      roleTitle: p.role_title,
      email: p.email,
    })),
    shares: (shares.data ?? []).map((s) => ({
      id: s.id,
      email: s.email,
      permission: s.permission,
      createdAt: s.created_at,
    })),
    links: (links.data ?? []).map((l) => ({
      id: l.id,
      token: l.token,
      includeTranscript: l.include_transcript,
      expiresAt: l.expires_at,
      accessCount: l.access_count,
      createdAt: l.created_at,
    })),
  };
}

/** Versão específica da ata (para ver/comparar). */
export async function getMinutesVersion(minutesId: string, version: number): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("document_versions")
    .select("content_md")
    .eq("minutes_id", minutesId)
    .eq("version", version)
    .maybeSingle();
  return data?.content_md ?? null;
}
