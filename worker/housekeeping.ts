import type { Admin } from "./admin";

/** Dias que uma conversa fica na lixeira antes de ser apagada para sempre (spec 16). */
export const TRASH_DAYS = Number(process.env.TRASH_RETENTION_DAYS ?? 30);

/**
 * Faxina periódica: apaga de vez o que passou do prazo na lixeira (dados e
 * arquivos de áudio) e limpa as respostas guardadas de Idempotency-Key.
 */
export async function runHousekeeping(admin: Admin): Promise<{ purged: number; files: number; expiredAudio: number }> {
  let purged = 0;
  let files = 0;
  let expiredAudio = 0;
  // O banco devolve no máximo 200 por vez; repete até esvaziar (com teto de segurança).
  for (let round = 0; round < 20; round++) {
    const { data, error } = await admin.rpc("purge_expired_trash", { p_days: TRASH_DAYS });
    if (error) throw new Error(`purge_expired_trash: ${error.message}`);
    const rows = data ?? [];
    if (!rows.length) break;
    purged += rows.length;
    const paths = rows.flatMap((r) => r.paths ?? []);
    for (let i = 0; i < paths.length; i += 100) {
      const { error: rmError } = await admin.storage.from("recordings").remove(paths.slice(i, i + 100));
      if (rmError) console.error("[faxina] arquivos não removidos:", rmError.message);
      else files += Math.min(100, paths.length - i);
    }
    if (rows.length < 200) break;
  }
  const { error } = await admin.rpc("cleanup_api_idempotency");
  if (error) console.error("[faxina] idempotency:", error.message);
  const { data: expired, error: expiredError } = await admin.rpc("list_expired_recording_audio");
  if (expiredError) throw new Error(`list_expired_recording_audio: ${expiredError.message}`);
  const pathsByRecording = new Map<string, Set<string>>();
  for (const row of expired ?? []) {
    const paths = pathsByRecording.get(row.recording_id) ?? new Set<string>();
    paths.add(row.path);
    pathsByRecording.set(row.recording_id, paths);
  }
  const expiredRecords = [...pathsByRecording.entries()];
  const completedIds: string[] = [];
  for (let i = 0; i < expiredRecords.length; i += 50) {
    const batch = expiredRecords.slice(i, i + 50);
    const paths = batch.flatMap(([, recordingPaths]) => [...recordingPaths]);
    const { error: rmError } = await admin.storage.from("recordings").remove(paths);
    if (rmError) {
      console.error("[faxina] áudios vencidos não removidos:", rmError.message);
      continue;
    }
    completedIds.push(...batch.map(([recordingId]) => recordingId));
    files += paths.length;
  }
  const uniqueIds = [...new Set(completedIds)];
  if (uniqueIds.length) {
    const { data, error: markError } = await admin.rpc("mark_expired_recording_audio_deleted", { p_ids: uniqueIds });
    if (markError) throw new Error(`mark_expired_recording_audio_deleted: ${markError.message}`);
    expiredAudio = data ?? 0;
  }
  return { purged, files, expiredAudio };
}
