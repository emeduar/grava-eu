"use client";

import { setMeetingMode } from "@/lib/actions/documents";
import { saveMeetingLocation } from "@/lib/actions/location";
import { saveNotes } from "@/lib/actions/uploads";
import { extensionFor } from "@/lib/audio/recorder";
import { buildBlob, deleteSession, updateSession, type LocalSession } from "@/lib/recording/local-store";
import { runUploadPipeline, type PipelineStage } from "@/lib/upload/pipeline";

export function baseMime(mime: string): string {
  return (mime.split(";")[0] || "audio/webm").trim().toLowerCase();
}

/**
 * Envia uma gravação guardada no aparelho (normal ou recuperada).
 * Só apaga os blocos locais depois que o servidor confirmou o arquivo.
 */
export async function uploadLocalSession(
  session: LocalSession,
  cb: { onStage?: (s: PipelineStage) => void; onProgress?: (f: number) => void; signal?: AbortSignal } = {},
): Promise<{ meetingId: string; blob: Blob }> {
  const { blob } = await buildBlob(session.id);
  if (blob.size === 0) throw new Error("empty_file");
  const mime = baseMime(session.mimeType || blob.type);
  const stamp = session.startedAt.slice(0, 16).replace(/[:T]/g, "-");

  const result = await runUploadPipeline({
    blob,
    meta: {
      kind: "recording",
      title: session.title,
      filename: `gravacao-${stamp}.${extensionFor(mime)}`,
      mimeType: mime,
      source: "device",
      recordedAt: session.startedAt,
      durationSeconds: Math.round(session.elapsedSeconds),
      clientRef: session.id,
      allowDuplicate: true,
      deviceLabel: session.deviceLabel,
    },
    ...cb,
  });
  if (result.status !== "done") throw new Error("unexpected_duplicate");

  await updateSession(session.id, { status: "stopped", meetingId: result.meetingId });
  if (session.notes.length > 0) {
    const saved = await saveNotes(
      result.meetingId,
      session.notes.map((n) => ({ clientRef: n.id, kind: n.kind, offsetSeconds: n.offsetSeconds, body: n.body })),
    );
    if (!saved.ok) throw new Error("notes_failed");
  }
  if (session.mode && session.mode !== "meeting") {
    // O modo decide o resultado da IA: tenta de novo uma vez se falhar.
    const ok = await setMeetingMode(result.meetingId, session.mode).catch(() => null);
    if (!ok?.ok) await setMeetingMode(result.meetingId, session.mode).catch(() => undefined);
  }
  if (session.location) {
    // A localização é um extra: se falhar, a gravação continua salva.
    await saveMeetingLocation({ meetingId: result.meetingId, ...session.location }).catch(() => undefined);
  }
  await deleteSession(session.id);
  return { meetingId: result.meetingId, blob };
}
