"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { dispatchJob } from "@/lib/processing/dispatch";
import { recordEvent } from "@/lib/audit/record";
import { createClient } from "@/lib/supabase/server";

type Fail = { ok: false; error: string };

export type RegisterResult =
  | {
      ok: true;
      duplicate: false;
      recordingId: string;
      meetingId: string;
      storagePath: string;
      status: string;
      resumed: boolean;
    }
  | { ok: true; duplicate: true; meetingId: string; title: string; createdAt: string }
  | Fail;

const SOURCES = ["device", "whatsapp", "phone_call", "voice_recorder", "telegram", "video_call", "other"] as const;

const registerSchema = z.object({
  kind: z.enum(["recording", "import"]),
  title: z.string().trim().max(200).optional(),
  filename: z.string().trim().min(1).max(255),
  mimeType: z.string().regex(/^(audio|video)\/[a-z0-9.+-]+$/),
  sizeBytes: z.number().int().positive(),
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  source: z.enum(SOURCES).default("device"),
  recordedAt: z.string().datetime({ offset: true }).optional(),
  durationSeconds: z
    .number()
    .int()
    .min(0)
    .max(24 * 3600)
    .optional(),
  clientRef: z.string().max(100).optional(),
  allowDuplicate: z.boolean().default(false),
  deviceLabel: z.string().max(200).optional(),
});

export type RegisterInput = z.input<typeof registerSchema>;

function errorCode(message: string | undefined): string {
  const m = /^([a-z_]+)$/.exec((message ?? "").trim());
  return m ? m[1] : "unknown";
}

/** Registra o arquivo antes do envio: confere limites do plano e duplicidade. */
export async function registerUpload(input: RegisterInput): Promise<RegisterResult> {
  await getCurrentUser();
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "unsupported_type" };
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("register_upload", {
    p_kind: v.kind,
    p_title: v.title ?? "",
    p_filename: v.filename,
    p_mime_type: v.mimeType,
    p_size_bytes: v.sizeBytes,
    p_sha256: v.sha256,
    p_source: v.source,
    p_recorded_at: v.recordedAt,
    p_duration_seconds: v.durationSeconds,
    p_client_ref: v.clientRef,
    p_allow_duplicate: v.allowDuplicate,
    p_device_label: v.deviceLabel,
  });
  if (error || !data) return { ok: false, error: errorCode(error?.message) };

  const r = data as Record<string, string | boolean>;
  if (r.duplicate) {
    return {
      ok: true,
      duplicate: true,
      meetingId: String(r.meeting_id),
      title: String(r.title),
      createdAt: String(r.created_at),
    };
  }
  return {
    ok: true,
    duplicate: false,
    recordingId: String(r.recording_id),
    meetingId: String(r.meeting_id),
    storagePath: String(r.storage_path),
    status: String(r.status),
    resumed: Boolean(r.resumed),
  };
}

/** Confirma o envio (o banco confere o arquivo no Storage) e coloca na fila. */
export async function completeUpload(recordingId: string): Promise<{ ok: true; meetingId: string } | Fail> {
  await getCurrentUser();
  if (!z.string().uuid().safeParse(recordingId).success) return { ok: false, error: "not_found" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("complete_upload", { p_recording_id: recordingId });
  if (error || !data) return { ok: false, error: errorCode(error?.message) };
  const r = data as { job_id: string; meeting_id: string };
  if (r.job_id) await dispatchJob(r.job_id);
  revalidatePath("/meetings");
  revalidatePath("/dashboard");
  return { ok: true, meetingId: r.meeting_id };
}

const noteSchema = z.object({
  clientRef: z.string().max(100),
  kind: z.enum(["note", "bookmark"]),
  offsetSeconds: z
    .number()
    .min(0)
    .max(24 * 3600),
  body: z.string().trim().max(2000).optional(),
});
export type NoteInput = z.input<typeof noteSchema>;

/** Salva notas e marcações (idempotente: reenviar não duplica). */
export async function saveNotes(meetingId: string, notes: NoteInput[]): Promise<{ ok: true } | Fail> {
  const user = await getCurrentUser();
  if (!user.organizationId || !z.string().uuid().safeParse(meetingId).success) return { ok: false, error: "not_found" };
  const parsed = z.array(noteSchema).max(500).safeParse(notes);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const rows = parsed.data
    .filter((n) => n.kind === "bookmark" || (n.body && n.body.length > 0))
    .map((n) => ({
      organization_id: user.organizationId!,
      meeting_id: meetingId,
      author_id: user.id,
      kind: n.kind,
      offset_seconds: Math.round(n.offsetSeconds * 100) / 100,
      body: n.body || null,
      client_ref: n.clientRef,
    }));
  if (rows.length === 0) return { ok: true };
  const supabase = await createClient();
  const { error } = await supabase
    .from("notes")
    .upsert(rows, { onConflict: "meeting_id,client_ref", ignoreDuplicates: true });
  if (error) return { ok: false, error: "save_failed" };
  revalidatePath(`/meetings/${meetingId}`);
  return { ok: true };
}

/** Reprocessar manualmente uma etapa que falhou. */
export async function retryJob(jobId: string): Promise<{ ok: true } | Fail> {
  await getCurrentUser();
  if (!z.string().uuid().safeParse(jobId).success) return { ok: false, error: "not_found" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("retry_processing_job", { p_job_id: jobId });
  if (error || !data) return { ok: false, error: errorCode(error?.message) };
  await dispatchJob(jobId);
  return { ok: true };
}

/** Descartar um envio interrompido que o usuário não quer mais. */
export async function discardPendingUpload(meetingId: string): Promise<{ ok: true } | Fail> {
  const user = await getCurrentUser();
  if (!z.string().uuid().safeParse(meetingId).success) return { ok: false, error: "not_found" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meetings")
    .delete()
    .eq("id", meetingId)
    .eq("owner_id", user.id)
    .eq("status", "draft")
    .select("id, title");
  if (error) return { ok: false, error: "delete_failed" };
  if (data?.length) await recordEvent(supabase, { action: "recording.discarded", entityType: "meeting", entityId: meetingId, metadata: { title: data[0].title } });
  revalidatePath("/import");
  return { ok: true };
}
