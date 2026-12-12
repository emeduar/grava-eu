"use client";

import { completeUpload, registerUpload, type RegisterInput } from "@/lib/actions/uploads";
import { sha256OfBlob } from "@/lib/media/hash";
import { UploadError, uploadToStorage } from "@/lib/upload/storage-upload";

export type PipelineStage = "hashing" | "registering" | "uploading" | "confirming";

export type PipelineResult =
  { status: "done"; meetingId: string } | { status: "duplicate"; meetingId: string; title: string; createdAt: string };

export class PipelineError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

/**
 * Fluxo completo de envio, igual para gravação e importação:
 * 1. calcula o hash (duplicidade e integridade);
 * 2. registra no banco (limites do plano, duplicidade, retomada);
 * 3. envia ao Storage privado com TUS (retomável);
 * 4. confirma — o banco confere o arquivo e cria o job de processamento.
 */
export async function runUploadPipeline(opts: {
  blob: Blob;
  meta: Omit<RegisterInput, "sizeBytes" | "sha256">;
  sha256?: string;
  onStage?: (stage: PipelineStage) => void;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}): Promise<PipelineResult & { sha256: string }> {
  const { blob, meta, onStage, onProgress, signal } = opts;
  if (typeof navigator !== "undefined" && !navigator.onLine) throw new PipelineError("offline");

  onStage?.("hashing");
  const sha256 = opts.sha256 ?? (await sha256OfBlob(blob, (f) => onProgress?.(f), signal));

  onStage?.("registering");
  let reg;
  try {
    reg = await registerUpload({ ...meta, sizeBytes: blob.size, sha256 });
  } catch {
    throw new PipelineError(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "network");
  }
  if (!reg.ok) throw new PipelineError(reg.error);
  if (reg.duplicate)
    return { status: "duplicate", meetingId: reg.meetingId, title: reg.title, createdAt: reg.createdAt, sha256 };

  if (reg.status === "uploading") {
    onStage?.("uploading");
    onProgress?.(0);
    try {
      await uploadToStorage({
        blob,
        path: reg.storagePath,
        contentType: meta.mimeType,
        signal,
        onProgress: (sent, total) => onProgress?.(total ? sent / total : 0),
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      throw new PipelineError(err instanceof UploadError ? err.code : "network");
    }
  }

  onStage?.("confirming");
  let done;
  try {
    done = await completeUpload(reg.recordingId);
  } catch {
    throw new PipelineError("network");
  }
  if (!done.ok) throw new PipelineError(done.error);
  return { status: "done", meetingId: done.meetingId, sha256 };
}
