import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Admin } from "./admin";
import { JobError } from "./errors";
import { computePeaks, extractAudio, probe } from "./ffmpeg";

const BUCKET = "recordings";

type Job = { id: string; recording_id: string | null; organization_id: string };

async function sha256File(path: string): Promise<string> {
  const h = createHash("sha256");
  await pipeline(createReadStream(path), h);
  return h.digest("hex");
}

/**
 * Etapa "extrair áudio" (spec 6.6 passos 1, 3 e 5):
 * baixa o original, confere a integridade (SHA-256), lê a duração, extrai o
 * áudio em M4A, gera a forma de onda e salva tudo. Idempotente: rodar de novo
 * sobrescreve o mesmo audio.m4a.
 */
export async function runExtractAudio(admin: Admin, job: Job): Promise<Record<string, unknown>> {
  if (!job.recording_id) throw new JobError("invalid_job", "Job sem arquivo associado.", false);

  const { data: rec, error } = await admin.from("recordings").select("*").eq("id", job.recording_id).single();
  if (error || !rec) throw new JobError("recording_missing", "O arquivo desta conversa não foi encontrado.", false);

  const { data: planRow } = await admin
    .from("subscriptions")
    .select("plans (max_duration_seconds)")
    .eq("organization_id", rec.organization_id)
    .maybeSingle();
  const maxDuration = planRow?.plans?.max_duration_seconds ?? 4 * 3600;

  const dir = await mkdtemp(join(tmpdir(), "grava-eu-"));
  const input = join(dir, "original");
  const output = join(dir, "audio.m4a");
  try {
    // 1) Baixar o original (em fluxo, sem carregar 1 GB na memória)
    const { data: signed, error: signErr } = await admin.storage.from(BUCKET).createSignedUrl(rec.storage_path, 600);
    if (signErr || !signed)
      throw new JobError("download_failed", "Não conseguimos ler o arquivo enviado. Vamos tentar de novo.");
    const res = await fetch(signed.signedUrl);
    if (!res.ok || !res.body)
      throw new JobError("download_failed", "Não conseguimos ler o arquivo enviado. Vamos tentar de novo.");
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(input));

    // 2) Integridade
    let verified: boolean | null = null;
    if (rec.sha256) {
      verified = (await sha256File(input)) === rec.sha256;
      if (!verified) throw new JobError("integrity", "O arquivo chegou diferente do original. Envie de novo.", false);
    }

    // 3) Conteúdo e duração
    let info;
    try {
      info = await probe(input);
    } catch {
      throw new JobError(
        "unreadable",
        "Não conseguimos abrir este arquivo. Ele pode estar corrompido ou num formato não suportado.",
        false,
      );
    }
    if (!info.hasAudio) throw new JobError("no_audio", "Não encontramos áudio neste arquivo.", false);

    // 4) Extrair áudio (também corrige gravações recuperadas sem duração no cabeçalho)
    try {
      await extractAudio(input, output);
    } catch {
      throw new JobError("ffmpeg_failed", "Não conseguimos preparar o áudio deste arquivo.", false);
    }
    const outInfo = await probe(output);
    const duration = Math.round(outInfo.durationSeconds ?? info.durationSeconds ?? 0);
    if (duration > maxDuration) {
      throw new JobError(
        "too_long",
        `O arquivo tem mais de ${Math.round(maxDuration / 3600)} horas, o limite do seu plano.`,
        false,
      );
    }
    const peaks = await computePeaks(output);
    const audioBytes = (await stat(output)).size;

    // 5) Salvar áudio preparado ao lado do original
    const audioPath = rec.storage_path.replace(/\/[^/]+$/, "/audio.m4a");
    const { error: upErr } = await admin.storage
      .from(BUCKET)
      .upload(audioPath, await readFile(output), { contentType: "audio/mp4", upsert: true });
    if (upErr) throw new JobError("upload_failed", "Não conseguimos salvar o áudio preparado. Vamos tentar de novo.");

    await admin
      .from("recordings")
      .update({ audio_path: audioPath, duration_seconds: duration, peaks, verified_sha256: verified })
      .eq("id", rec.id);
    await admin.from("meetings").update({ duration_seconds: duration }).eq("id", rec.meeting_id);

    return { duration_seconds: duration, audio_bytes: audioBytes, had_video: info.hasVideo, format: info.formatName };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
