import { z } from "zod";
import { CoreError, dbError, isUuid, type Sb } from "./meetings";

export const IMPORT_SOURCES = ["device", "whatsapp", "phone_call", "voice_recorder", "telegram", "video_call", "other"] as const;

export const uploadInputSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  mime_type: z.string().regex(/^(audio|video)\/[a-z0-9.+-]+$/, "Use um tipo de áudio ou vídeo, ex.: audio/mpeg"),
  size_bytes: z.number().int().positive(),
  title: z.string().trim().max(200).optional(),
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  source: z.enum(IMPORT_SOURCES).default("device"),
  recorded_at: z.string().datetime({ offset: true }).optional(),
  duration_seconds: z
    .number()
    .int()
    .min(0)
    .max(24 * 3600)
    .optional(),
  allow_duplicate: z.boolean().default(false),
});
export type UploadInput = z.infer<typeof uploadInputSchema>;

/**
 * Registra um arquivo para envio (confere limites do plano e duplicidade) e
 * devolve um endereço de envio assinado. Depois do envio, chame completeUpload.
 */
export async function registerUpload(sb: Sb, kind: "recording" | "import", v: UploadInput) {
  const { data, error } = await sb.rpc("register_upload", {
    p_kind: kind,
    p_title: v.title ?? "",
    p_filename: v.filename,
    p_mime_type: v.mime_type,
    p_size_bytes: v.size_bytes,
    p_sha256: v.sha256,
    p_source: v.source,
    p_recorded_at: v.recorded_at,
    p_duration_seconds: v.duration_seconds,
    p_allow_duplicate: v.allow_duplicate,
    p_device_label: "API",
  });
  if (error || !data) throw dbError(error, "Não foi possível registrar o arquivo.");
  const r = data as Record<string, string | boolean>;
  if (r.duplicate) {
    throw new CoreError("conflict", `Arquivo já importado na conversa ${String(r.meeting_id)}. Envie allow_duplicate: true para importar mesmo assim.`);
  }
  const path = String(r.storage_path);
  const { data: signed, error: signError } = await sb.storage.from("recordings").createSignedUploadUrl(path);
  if (signError || !signed) throw new CoreError("failed", "Não foi possível gerar o endereço de envio.");
  return {
    upload_id: String(r.recording_id),
    meeting_id: String(r.meeting_id),
    status: String(r.status),
    upload: {
      method: "PUT",
      url: signed.signedUrl,
      token: signed.token,
      path,
      headers: { "Content-Type": v.mime_type },
      note: "Envie o arquivo com PUT nesse endereço (até 2 horas). Depois chame POST /api/v1/uploads/{id}/complete.",
    },
  };
}

export async function completeUpload(sb: Sb, recordingId: string): Promise<{ meetingId: string; jobId: string | null }> {
  if (!isUuid(recordingId)) throw new CoreError("not_found", "Envio não encontrado.");
  const { data, error } = await sb.rpc("complete_upload", { p_recording_id: recordingId });
  if (error || !data) throw dbError(error, "O arquivo ainda não chegou. Envie e tente de novo.");
  const r = data as { job_id: string | null; meeting_id: string };
  return { meetingId: r.meeting_id, jobId: r.job_id };
}

export async function getUpload(sb: Sb, recordingId: string) {
  if (!isUuid(recordingId)) throw new CoreError("not_found", "Envio não encontrado.");
  const { data, error } = await sb
    .from("recordings")
    .select(
      "id, meeting_id, kind, status, source, original_filename, mime_type, size_bytes, duration_seconds, sha256, verified_sha256, recorded_at, imported_at, uploaded_at, device_label, created_at",
    )
    .eq("id", recordingId)
    .maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new CoreError("not_found", "Envio não encontrado.");
  const { data: jobs } = await sb
    .from("processing_jobs")
    .select("id, kind, status, attempts, last_error, updated_at")
    .eq("meeting_id", data.meeting_id)
    .order("created_at");
  return { ...data, size_bytes: Number(data.size_bytes), jobs: jobs ?? [] };
}
