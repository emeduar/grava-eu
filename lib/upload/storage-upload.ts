"use client";

import * as tus from "tus-js-client";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/client";

/** O Supabase Storage exige blocos de exatamente 6 MB no protocolo TUS. */
const CHUNK_SIZE = 6 * 1024 * 1024;
export const RECORDINGS_BUCKET = "recordings";

async function accessToken(): Promise<string> {
  const { data } = await createClient().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new UploadError("not_authenticated");
  return token;
}

export class UploadError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

/**
 * Envio retomável (TUS) para o Storage privado. Se a conexão cair ou a página
 * for recarregada, o próximo envio do mesmo arquivo continua de onde parou:
 * o endereço do envio fica salvo no navegador com uma "impressão digital"
 * baseada no caminho de destino.
 */
export function uploadToStorage(opts: {
  blob: Blob;
  path: string;
  contentType: string;
  onProgress?: (sent: number, total: number) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const { blob, path, contentType, onProgress, signal } = opts;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err?: unknown) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve();
    };

    const upload = new tus.Upload(blob, {
      endpoint: `${publicEnv.supabaseUrl}/storage/v1/upload/resumable`,
      chunkSize: CHUNK_SIZE,
      retryDelays: [0, 1000, 3000, 5000, 10000, 20000],
      removeFingerprintOnSuccess: true,
      uploadDataDuringCreation: true,
      storeFingerprintForResuming: true,
      fingerprint: async () => `grava-eu:${path}:${blob.size}`,
      metadata: {
        bucketName: RECORDINGS_BUCKET,
        objectName: path,
        contentType,
        cacheControl: "3600",
      },
      headers: { "x-upsert": "false" },
      // O token é renovado a cada requisição: envios longos não expiram no meio.
      onBeforeRequest: async (req) => {
        req.setHeader("authorization", `Bearer ${await accessToken()}`);
        req.setHeader("apikey", publicEnv.supabaseAnonKey);
      },
      onProgress: (sent, total) => onProgress?.(sent, total),
      onSuccess: () => finish(),
      onShouldRetry: (err) => {
        const status = (err as tus.DetailedError).originalResponse?.getStatus?.() ?? 0;
        return status === 0 || status >= 500 || status === 429;
      },
      onError: (err) => {
        const status = (err as tus.DetailedError).originalResponse?.getStatus?.() ?? 0;
        const body = (err as tus.DetailedError).originalResponse?.getBody?.() ?? "";
        // Já existe no Storage: um envio anterior terminou, mas a confirmação não chegou.
        if (status === 409 || /already exists|Duplicate/i.test(body)) return finish();
        if (typeof navigator !== "undefined" && !navigator.onLine) return finish(new UploadError("offline"));
        if (status === 413) return finish(new UploadError("file_too_large"));
        finish(new UploadError(status ? `http_${status}` : "network"));
      },
    });

    signal?.addEventListener("abort", () => {
      upload.abort().catch(() => {});
      finish(new DOMException("Cancelado", "AbortError"));
    });

    upload
      .findPreviousUploads()
      .then((previous) => {
        if (previous.length > 0) upload.resumeFromPreviousUpload(previous[0]);
        upload.start();
      })
      .catch(() => upload.start());
  });
}
