"use client";

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { CaptureMode } from "@/lib/capture-modes";

/**
 * Armazenamento local da gravação (spec 5.2). Cada bloco que o MediaRecorder
 * entrega (a cada 2 s) é gravado no IndexedDB na hora. Se a aba fechar, o
 * navegador travar ou a internet cair, os blocos continuam no aparelho e a
 * gravação pode ser reconstruída e enviada depois.
 */

export type LocalNote = {
  id: string;
  kind: "note" | "bookmark";
  offsetSeconds: number;
  body?: string;
};

export type LocalSessionStatus = "recording" | "stopped" | "uploaded";

export type LocalSession = {
  id: string;
  /** Dono da gravação: evita enviar com a conta errada num aparelho compartilhado. */
  userId: string;
  title: string;
  mimeType: string;
  startedAt: string;
  updatedAt: string;
  elapsedSeconds: number;
  chunkCount: number;
  bytes: number;
  status: LocalSessionStatus;
  notes: LocalNote[];
  meetingId?: string;
  deviceLabel?: string;
  /** Modo escolhido (Reunião ou Ideias). Sem valor = Reunião. */
  mode?: CaptureMode;
  /** Onde a gravação começou (só com a permissão do navegador). */
  location?: { lat: number; lng: number; accuracy: number | null; capturedAt: string };
};

type ChunkRow = { sessionId: string; seq: number; blob: Blob };

interface GravaEuDB extends DBSchema {
  sessions: { key: string; value: LocalSession; indexes: { by_user: string } };
  chunks: { key: [string, number]; value: ChunkRow; indexes: { by_session: string } };
}

let dbPromise: Promise<IDBPDatabase<GravaEuDB>> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = openDB<GravaEuDB>("grava-eu-recordings", 1, {
      upgrade(database) {
        const sessions = database.createObjectStore("sessions", { keyPath: "id" });
        sessions.createIndex("by_user", "userId");
        const chunks = database.createObjectStore("chunks", { keyPath: ["sessionId", "seq"] });
        chunks.createIndex("by_session", "sessionId");
      },
    });
  }
  return dbPromise;
}

export function isLocalStoreAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

export async function createSession(
  s: Omit<LocalSession, "updatedAt" | "chunkCount" | "bytes" | "elapsedSeconds" | "status" | "notes">,
): Promise<LocalSession> {
  const session: LocalSession = {
    ...s,
    updatedAt: new Date().toISOString(),
    elapsedSeconds: 0,
    chunkCount: 0,
    bytes: 0,
    status: "recording",
    notes: [],
  };
  await (await db()).put("sessions", session);
  return session;
}

/** Grava um bloco e atualiza o resumo da sessão na mesma transação. */
export async function appendChunk(sessionId: string, seq: number, blob: Blob, elapsedSeconds: number): Promise<void> {
  const tx = (await db()).transaction(["sessions", "chunks"], "readwrite");
  const sessions = tx.objectStore("sessions");
  await tx.objectStore("chunks").put({ sessionId, seq, blob });
  const s = await sessions.get(sessionId);
  if (s) {
    s.chunkCount = Math.max(s.chunkCount, seq + 1);
    s.bytes += blob.size;
    s.elapsedSeconds = Math.max(s.elapsedSeconds, elapsedSeconds);
    s.updatedAt = new Date().toISOString();
    await sessions.put(s);
  }
  await tx.done;
}

export async function updateSession(id: string, patch: Partial<LocalSession>): Promise<LocalSession | undefined> {
  const database = await db();
  const s = await database.get("sessions", id);
  if (!s) return undefined;
  const next = { ...s, ...patch, updatedAt: new Date().toISOString() };
  await database.put("sessions", next);
  return next;
}

export async function getSession(id: string) {
  return (await db()).get("sessions", id);
}

/** Gravações deste usuário que ainda não foram enviadas (para recuperação). */
export async function listPendingSessions(userId: string): Promise<LocalSession[]> {
  const all = await (await db()).getAllFromIndex("sessions", "by_user", userId);
  return all
    .filter((s) => s.status !== "uploaded" && s.chunkCount > 0)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/**
 * Reconstrói o arquivo juntando os blocos na ordem. Os blocos do MediaRecorder
 * formam um fluxo contínuo, então a simples concatenação gera um arquivo válido.
 * Retorna também quantos blocos estavam faltando (verificação de integridade).
 */
export async function buildBlob(sessionId: string): Promise<{ blob: Blob; missing: number }> {
  const database = await db();
  const session = await database.get("sessions", sessionId);
  const rows = await database.getAllFromIndex("chunks", "by_session", sessionId);
  rows.sort((a, b) => a.seq - b.seq);
  const expected = session?.chunkCount ?? rows.length;
  const type = session?.mimeType || rows[0]?.blob.type || "audio/webm";
  return {
    blob: new Blob(
      rows.map((r) => r.blob),
      { type },
    ),
    missing: Math.max(0, expected - rows.length),
  };
}

/** Apaga os blocos depois que o servidor confirmou o envio. */
export async function deleteSession(sessionId: string): Promise<void> {
  const database = await db();
  const tx = database.transaction(["sessions", "chunks"], "readwrite");
  const keys = await tx.objectStore("chunks").index("by_session").getAllKeys(sessionId);
  await Promise.all(keys.map((k) => tx.objectStore("chunks").delete(k)));
  await tx.objectStore("sessions").delete(sessionId);
  await tx.done;
}

/** Espaço livre estimado no aparelho (spec 30.4: alertar abaixo de 500 MB). */
export async function freeSpaceBytes(): Promise<number | null> {
  try {
    if (!navigator.storage?.estimate) return null;
    const { quota, usage } = await navigator.storage.estimate();
    if (quota == null || usage == null) return null;
    return quota - usage;
  } catch {
    return null;
  }
}

export async function requestPersistentStorage(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch {
    // opcional
  }
}

export const LOW_SPACE_BYTES = 500 * 1024 * 1024;
