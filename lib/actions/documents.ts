"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MINUTES_TEMPLATES } from "@/lib/ai/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { recordEvent, type AuditEvent } from "@/lib/audit/record";
import { dispatchJob } from "@/lib/processing/dispatch";
import { createClient } from "@/lib/supabase/server";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const uuid = z.string().uuid();

function errorCode(message: string | undefined): string {
  const m = /^([a-z_]+)$/.exec((message ?? "").trim());
  return m ? m[1] : "unknown";
}

type Sb = Awaited<ReturnType<typeof createClient>>;

/**
 * Executa a ação e, se deu certo, registra no Histórico (`audit`).
 * Por padrão o registro aponta para a conversa; tarefas informam a própria entidade.
 */
async function run<T>(
  meetingId: string,
  fn: (sb: Sb) => Promise<{ data: T; error: { message: string } | null }>,
  audit?: Pick<AuditEvent, "action" | "metadata" | "entityType" | "entityId"> | ((sb: Sb) => Promise<AuditEvent>),
): Promise<ActionResult<T>> {
  await getCurrentUser();
  if (!uuid.safeParse(meetingId).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data, error } = await fn(supabase);
  if (error) return { ok: false, error: errorCode(error.message) };
  if (audit) {
    const e = typeof audit === "function" ? await audit(supabase) : audit;
    await recordEvent(supabase, { entityType: "meeting", entityId: meetingId, ...e });
  }
  revalidatePath(`/meetings/${meetingId}`);
  return { ok: true, data };
}

async function taskTitle(sb: Sb, taskId: string): Promise<string | null> {
  const { data } = await sb.from("action_items").select("title").eq("id", taskId).maybeSingle();
  return data?.title ?? null;
}

// ---------------------------------------------------------------------------
// "Quem está falando?" (spec 9)
// ---------------------------------------------------------------------------
const identifySchema = z.object({
  meetingId: uuid,
  speakerId: uuid,
  scope: z.enum(["voice", "segment", "from_here"]),
  segmentId: uuid.nullable(),
  participantId: uuid.nullable(),
  name: z.string().trim().max(120).optional(),
  company: z.string().trim().max(120).optional(),
  roleTitle: z.string().trim().max(120).optional(),
  email: z.union([z.literal(""), z.string().trim().email().max(254)]).optional(),
});

export async function identifySpeaker(input: z.input<typeof identifySchema>): Promise<ActionResult> {
  const p = identifySchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const v = p.data;
  if (!v.participantId && !v.name) return { ok: false, error: "name_required" };
  return run(v.meetingId, async (sb) => {
    const r = await sb.rpc("identify_speaker", {
      p_meeting: v.meetingId,
      p_speaker: v.speakerId,
      p_scope: v.scope,
      p_segment: v.segmentId ?? undefined,
      p_participant: v.participantId ?? undefined,
      p_new: { name: v.name ?? "", company: v.company ?? "", role_title: v.roleTitle ?? "", email: v.email ?? "" },
    });
    return { data: undefined, error: r.error };
  }, { action: "speaker.identified", metadata: { name: v.name ?? null, scope: v.scope } });
}

export async function reassignSegment(meetingId: string, segmentId: string, toSpeakerId: string | null) {
  if (!uuid.safeParse(segmentId).success || (toSpeakerId && !uuid.safeParse(toSpeakerId).success))
    return { ok: false, error: "invalid" } as const;
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("reassign_segment", { p_segment: segmentId, p_to_speaker: toSpeakerId ?? undefined });
    return { data: undefined, error: r.error };
  }, { action: "speaker.reassigned" });
}

export async function mergeSpeakers(meetingId: string, sourceId: string, targetId: string) {
  if (!uuid.safeParse(sourceId).success || !uuid.safeParse(targetId).success) return { ok: false, error: "invalid" } as const;
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("merge_speakers", { p_meeting: meetingId, p_source: sourceId, p_target: targetId });
    return { data: undefined, error: r.error };
  }, { action: "speakers.merged" });
}

export async function splitSegment(meetingId: string, segmentId: string, charIndex: number, secondSpeakerId: string | null) {
  if (!uuid.safeParse(segmentId).success || !Number.isInteger(charIndex) || charIndex < 1)
    return { ok: false, error: "invalid" } as const;
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("split_segment", {
      p_segment: segmentId,
      p_char_index: charIndex,
      p_second_speaker: secondSpeakerId ?? undefined,
    });
    return { data: undefined, error: r.error };
  }, { action: "segment.split" });
}

export async function undoSpeakerChange(meetingId: string, changeId: number) {
  if (!Number.isInteger(changeId)) return { ok: false, error: "invalid" } as const;
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("undo_speaker_change", { p_change: changeId });
    return { data: undefined, error: r.error };
  }, { action: "speaker_change.undone" });
}

export async function editSegmentText(meetingId: string, segmentId: string, text: string) {
  if (!uuid.safeParse(segmentId).success || !text.trim() || text.length > 20000) return { ok: false, error: "invalid" } as const;
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("edit_segment_text", { p_segment: segmentId, p_text: text });
    return { data: undefined, error: r.error };
  }, { action: "segment.edited" });
}

// ---------------------------------------------------------------------------
// IA e ata (spec 11 e 12)
// ---------------------------------------------------------------------------
export async function requestAnalysis(meetingId: string, template?: string) {
  if (template && !(template in MINUTES_TEMPLATES)) return { ok: false, error: "invalid_template" } as const;
  const res = await run(meetingId, async (sb) => {
    const r = await sb.rpc("request_analysis", { p_meeting: meetingId, p_template: template });
    return { data: (r.data as string | null) ?? null, error: r.error };
  });
  if (res.ok && res.data) await dispatchJob(res.data);
  return res;
}

export async function saveMinutes(meetingId: string, minutesId: string, content: string, note?: string) {
  if (!uuid.safeParse(minutesId).success || !content.trim() || content.length > 200000)
    return { ok: false, error: "invalid" } as const;
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("save_minutes_version", { p_minutes: minutesId, p_content: content, p_note: note ?? undefined });
    return { data: undefined, error: r.error };
  });
}

export async function approveMinutes(meetingId: string, minutesId: string) {
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("approve_minutes", { p_minutes: minutesId });
    return { data: undefined, error: r.error };
  });
}

export async function restoreMinutesVersion(meetingId: string, minutesId: string, version: number) {
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("restore_minutes_version", { p_minutes: minutesId, p_version: version });
    return { data: undefined, error: r.error };
  }, { action: "minutes.version_restored", metadata: { version } });
}

export async function loadMinutesVersion(meetingId: string, minutesId: string, version: number) {
  return run(meetingId, async (sb) => {
    const r = await sb
      .from("document_versions")
      .select("content_md")
      .eq("minutes_id", minutesId)
      .eq("version", version)
      .maybeSingle();
    return { data: r.data?.content_md ?? null, error: r.error };
  });
}

export async function updateMinutesSettings(meetingId: string, minutesId: string, header: string, footer: string) {
  if (header.length > 200 || footer.length > 200) return { ok: false, error: "invalid" } as const;
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("update_minutes_settings", { p_minutes: minutesId, p_header: header, p_footer: footer });
    return { data: undefined, error: r.error };
  }, { action: "minutes.settings_updated" });
}

// ---------------------------------------------------------------------------
// Plano de ação (spec 13)
// ---------------------------------------------------------------------------
const STATUSES = ["awaiting_confirmation", "todo", "in_progress", "waiting", "blocked", "done", "canceled"] as const;
const taskSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    description: z.string().max(4000).nullable(),
    assignee_name: z.string().max(120).nullable(),
    status: z.enum(STATUSES),
    priority: z.enum(["low", "medium", "high", "urgent"]),
    due_at: z.string().datetime({ offset: true }).nullable(),
    notes: z.string().max(4000).nullable(),
  })
  .partial();

export async function updateTask(meetingId: string, taskId: string, fields: z.input<typeof taskSchema>) {
  const p = taskSchema.safeParse(fields);
  if (!p.success || !uuid.safeParse(taskId).success) return { ok: false, error: "invalid" } as const;
  const res = await run(meetingId, async (sb) => {
    const r = await sb.rpc("update_action_item", { p_id: taskId, p_fields: p.data as never });
    return { data: undefined, error: r.error };
  }, async (sb) => ({
      action: "task.updated",
      entityType: "action_item",
      entityId: taskId,
      metadata: { title: p.data.title ?? (await taskTitle(sb, taskId)), meeting_id: meetingId, fields: Object.keys(p.data) },
    }));
  revalidatePath("/tasks");
  return res;
}

const taskListStatusSchema = z.enum(["todo", "in_progress", "waiting", "blocked", "done", "canceled"]);

/** Conclui uma tarefa da lista geral sem permitir pular a confirmação de sugestão da IA. */
export async function setTaskListStatus(taskId: string, status: z.input<typeof taskListStatusSchema>) {
  const parsedId = uuid.safeParse(taskId);
  const parsedStatus = taskListStatusSchema.safeParse(status);
  if (!parsedId.success || !parsedStatus.success) return { ok: false, error: "invalid" } as const;
  await getCurrentUser();
  const supabase = await createClient();
  const { data: task, error: readError } = await supabase
    .from("action_items")
    .select("id, meeting_id, title, status")
    .eq("id", taskId)
    .maybeSingle();
  if (readError) return { ok: false, error: errorCode(readError.message) } as const;
  if (!task) return { ok: false, error: "not_found" } as const;
  if (task.status === "awaiting_confirmation" && parsedStatus.data === "done") {
    return { ok: false, error: "confirmation_required" } as const;
  }
  const { error } = await supabase.rpc("update_action_item", {
    p_id: taskId,
    p_fields: { status: parsedStatus.data },
  });
  if (error) return { ok: false, error: errorCode(error.message) } as const;
  await recordEvent(supabase, {
    action: "task.updated",
    entityType: "action_item",
    entityId: taskId,
    metadata: { title: task.title, meeting_id: task.meeting_id, fields: ["status"] },
  });
  revalidatePath("/tasks");
  if (task.meeting_id) revalidatePath(`/meetings/${task.meeting_id}`);
  return { ok: true } as const;
}

export async function createTask(meetingId: string, title: string, assignee: string | null, dueAt: string | null) {
  if (!title.trim() || title.length > 300) return { ok: false, error: "invalid" } as const;
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("create_action_item", {
      p_meeting: meetingId,
      p_title: title,
      p_assignee: assignee ?? undefined,
      p_due_at: dueAt ?? undefined,
    });
    return { data: undefined, error: r.error };
  }, { action: "task.created", entityType: "action_item", entityId: null, metadata: { title: title.trim(), meeting_id: meetingId } });
}

export async function deleteTask(meetingId: string, taskId: string) {
  if (!uuid.safeParse(taskId).success) return { ok: false, error: "invalid" } as const;
  let title: string | null = null;
  return run(meetingId, async (sb) => {
    title = await taskTitle(sb, taskId);
    const r = await sb.rpc("delete_action_item", { p_id: taskId });
    return { data: undefined, error: r.error };
  }, async () => ({ action: "task.deleted", entityType: "action_item", entityId: taskId, metadata: { title, meeting_id: meetingId } }));
}

// ---------------------------------------------------------------------------
// Compartilhamento
// ---------------------------------------------------------------------------
export async function shareMeeting(meetingId: string, email: string, permission: "viewer" | "editor") {
  if (!z.string().trim().email().safeParse(email).success) return { ok: false, error: "invalid_email" } as const;
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("share_meeting", { p_meeting: meetingId, p_email: email.trim(), p_permission: permission });
    return { data: undefined, error: r.error };
  });
}

export async function revokeShare(meetingId: string, shareId: string) {
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("revoke_share", { p_share: shareId });
    return { data: undefined, error: r.error };
  });
}

export async function createShareLink(meetingId: string, days: number, includeTranscript: boolean) {
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("create_share_link", {
      p_meeting: meetingId,
      p_days: days,
      p_include_transcript: includeTranscript,
    });
    return { data: (r.data as string | null) ?? null, error: r.error };
  });
}

export async function revokeShareLink(meetingId: string, linkId: string) {
  return run(meetingId, async (sb) => {
    const r = await sb.rpc("revoke_share_link", { p_link: linkId });
    return { data: undefined, error: r.error };
  }, { action: "meeting.link_revoked" });
}
