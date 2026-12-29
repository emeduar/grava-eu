import { ProviderError } from "../lib/providers/errors";
import { getTranscriptionProvider } from "../lib/transcription";
import { clampSegmentsToDuration } from "../lib/transcription/clamp";
import type { Admin } from "./admin";
import { JobError } from "./errors";

const BUCKET = "recordings";

type Job = { id: string; recording_id: string | null; organization_id: string; meeting_id?: string };

export function toJobError(err: unknown, fallback: string): JobError {
  if (err instanceof JobError) return err;
  if (err instanceof ProviderError) return new JobError(err.code, err.userMessage, err.retryable);
  return new JobError("unexpected", fallback, true);
}

/**
 * Etapa "transcrever" (spec 7 e 8): envia o áudio preparado ao provedor
 * configurado (Deepgram ou AssemblyAI) por URL temporária, normaliza a
 * resposta e grava transcrição, vozes e trechos de uma vez (save_transcript).
 */
export async function runTranscribe(admin: Admin, job: Job): Promise<Record<string, unknown>> {
  const provider = getTranscriptionProvider();
  if (!provider)
    throw new JobError("provider_not_configured", "A transcrição ainda não está ligada (falta a chave do serviço).", true);
  if (!job.recording_id) throw new JobError("invalid_job", "Job sem arquivo associado.", false);

  const { data: rec, error } = await admin.from("recordings").select("*").eq("id", job.recording_id).single();
  if (error || !rec) throw new JobError("recording_missing", "O arquivo desta conversa não foi encontrado.", false);
  const path = rec.audio_path ?? rec.storage_path;

  // URL válida por 6 h: o provedor baixa o áudio direto do Storage privado
  const { data: signed } = await admin.storage.from(BUCKET).createSignedUrl(path, 6 * 3600);
  if (!signed) throw new JobError("download_failed", "Não conseguimos ler o áudio. Vamos tentar de novo.");

  const { data: vocab } = await admin
    .from("participants")
    .select("name, company")
    .eq("organization_id", rec.organization_id)
    .limit(100);
  const vocabulary = [
    ...new Set((vocab ?? []).flatMap((p) => [p.name, p.company]).filter((v): v is string => Boolean(v))),
  ];

  let result;
  try {
    result = await provider.transcribe({
      audioUrl: signed.signedUrl,
      language: rec.language || "pt-BR",
      vocabulary,
      durationSeconds: rec.duration_seconds,
    });
  } catch (err) {
    throw toJobError(err, "O serviço de transcrição falhou. Vamos tentar de novo.");
  }

  const duration = rec.duration_seconds ?? result.durationSeconds ?? null;
  const segments = clampSegmentsToDuration(result.segments, duration);
  const { data: saved, error: saveErr } = await admin.rpc("save_transcript", {
    p_job_id: job.id,
    p_payload: {
      provider: result.provider,
      model: result.model,
      language: result.language,
      duration_seconds: duration,
      confidence: result.confidence,
      is_test: result.isTest,
      request_id: result.requestId,
      segments: segments.map((s) => ({
        start: s.start,
        end: s.end,
        speaker: s.speaker,
        text: s.text,
        confidence: s.confidence,
        flags: s.flags,
      })),
    } as never,
  });
  if (saveErr) throw new Error(`save_transcript: ${saveErr.message}`);
  return { ...(saved as Record<string, unknown>), duration_seconds: duration, provider: result.provider, is_test: result.isTest };
}
