"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { generateApiKey } from "@/lib/api/keys";
import { getCurrentUser } from "@/lib/auth/session";
import {
  bulkMeetings,
  emptyTrash,
  CoreError,
  createFolder,
  createTag,
  deleteFolder,
  deleteTag,
  importTranscript,
  renameFolder,
  setMeetingTags,
  updateMeeting,
  type BulkAction,
} from "@/lib/core/meetings";
import { dispatchJob } from "@/lib/processing/dispatch";
import { createClient } from "@/lib/supabase/server";
import { parseTranscript, type ImportFormat } from "@/lib/transcript/formats";

export type OrganizeResult<T = void> = { ok: true; data?: T } | { ok: false; error: string };

const uuid = z.string().uuid();

/** Roda a ação e traduz erros em mensagens curtas, em português, para a tela. */
async function attempt<T>(fn: () => Promise<T>, paths: string[] = ["/meetings"]): Promise<OrganizeResult<T>> {
  try {
    const data = await fn();
    for (const p of paths) revalidatePath(p);
    return { ok: true, data };
  } catch (e) {
    if (e instanceof CoreError) {
      if (e.code === "conflict") return { ok: false, error: "Já existe um item com esse nome." };
      return { ok: false, error: e.message };
    }
    console.error("[organize]", e);
    return { ok: false, error: "Não foi possível concluir. Tente de novo." };
  }
}

// ---------------------------------------------------------------------------
// Conversas (uma ou várias)
// ---------------------------------------------------------------------------
const bulkSchema = z.object({
  ids: z.array(uuid).min(1).max(200),
  action: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("favorite"), value: z.boolean() }),
    z.object({ kind: z.literal("archive"), value: z.boolean() }),
    z.object({ kind: z.literal("move"), folderId: uuid.nullable() }),
    z.object({ kind: z.literal("tag"), tagId: uuid, value: z.boolean() }),
    z.object({ kind: z.literal("trash") }),
    z.object({ kind: z.literal("restore") }),
    z.object({ kind: z.literal("purge") }),
  ]),
});

export async function bulkMeetingsAction(input: { ids: string[]; action: BulkAction }): Promise<OrganizeResult<number>> {
  const p = bulkSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Seleção inválida." };
  const user = await getCurrentUser();
  const sb = await createClient();
  const paths = ["/meetings", "/dashboard", ...p.data.ids.slice(0, 20).map((id) => `/meetings/${id}`)];
  return attempt(() => bulkMeetings(sb, user.id, p.data.ids, p.data.action as BulkAction), paths);
}

export async function emptyTrashAction(): Promise<OrganizeResult<number>> {
  const user = await getCurrentUser();
  const sb = await createClient();
  return attempt(() => emptyTrash(sb, user.id), ["/meetings", "/dashboard"]);
}

const patchSchema = z.object({
  id: uuid,
  title: z.string().trim().min(1).max(200).optional(),
  isFavorite: z.boolean().optional(),
  archived: z.boolean().optional(),
  folderId: uuid.nullable().optional(),
});

export async function updateMeetingAction(input: z.input<typeof patchSchema>): Promise<OrganizeResult> {
  const p = patchSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Dados inválidos." };
  const user = await getCurrentUser();
  const sb = await createClient();
  const { id, ...patch } = p.data;
  return attempt(async () => {
    await updateMeeting(sb, user.id, id, patch);
  }, ["/meetings", `/meetings/${id}`, "/dashboard"]);
}

export async function setMeetingTagsAction(meetingId: string, tagIds: string[]): Promise<OrganizeResult> {
  const p = z.object({ meetingId: uuid, tagIds: z.array(uuid).max(30) }).safeParse({ meetingId, tagIds });
  if (!p.success) return { ok: false, error: "Etiquetas inválidas." };
  const user = await getCurrentUser();
  const sb = await createClient();
  return attempt(() => setMeetingTags(sb, user.id, meetingId, tagIds), ["/meetings", `/meetings/${meetingId}`]);
}

// ---------------------------------------------------------------------------
// Pastas e etiquetas
// ---------------------------------------------------------------------------
function requireOrg(orgId: string | null): string {
  if (!orgId) throw new CoreError("forbidden", "Sua conta ainda não tem um espaço de trabalho. Termine o cadastro inicial.");
  return orgId;
}

export async function createFolderAction(name: string, parentId: string | null = null): Promise<OrganizeResult<string>> {
  const user = await getCurrentUser();
  const sb = await createClient();
  return attempt(() => createFolder(sb, requireOrg(user.organizationId), name, parentId));
}

export async function renameFolderAction(id: string, name: string): Promise<OrganizeResult> {
  await getCurrentUser();
  const sb = await createClient();
  return attempt(() => renameFolder(sb, id, name));
}

export async function deleteFolderAction(id: string): Promise<OrganizeResult> {
  await getCurrentUser();
  const sb = await createClient();
  return attempt(() => deleteFolder(sb, id));
}

export async function createTagAction(name: string, colorIndex = 0): Promise<OrganizeResult<string>> {
  const user = await getCurrentUser();
  const sb = await createClient();
  return attempt(() => createTag(sb, requireOrg(user.organizationId), name, colorIndex));
}

export async function deleteTagAction(id: string): Promise<OrganizeResult> {
  await getCurrentUser();
  const sb = await createClient();
  return attempt(() => deleteTag(sb, id));
}

// ---------------------------------------------------------------------------
// Chaves de API (Perfil)
// ---------------------------------------------------------------------------
const keySchema = z.object({
  name: z.string().trim().min(1).max(80),
  write: z.boolean(),
  expiresDays: z.union([z.literal(30), z.literal(90), z.literal(365), z.null()]),
});

const KEY_ERRORS: Record<string, string> = {
  too_many_keys: "Você já tem 10 chaves ativas. Revogue uma antes de criar outra.",
  invalid_expiration: "Validade inválida.",
  forbidden: "Sua conta ainda não tem um espaço de trabalho.",
};

/** Cria a chave e devolve o texto completo UMA vez. O banco guarda só o hash. */
export async function createApiKeyAction(
  input: z.input<typeof keySchema>,
): Promise<OrganizeResult<{ token: string; prefix: string }>> {
  const p = keySchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Dê um nome à chave (até 80 caracteres)." };
  await getCurrentUser();
  const sb = await createClient();
  const key = generateApiKey();
  const { error } = await sb.rpc("create_api_key", {
    p_name: p.data.name,
    p_scopes: p.data.write ? ["read", "write"] : ["read"],
    // null = sem validade (o tipo gerado não sabe que o argumento aceita nulo)
    p_expires_days: p.data.expiresDays as number,
    p_prefix: key.prefix,
    p_hash: key.hash,
  });
  if (error) {
    const code = /([a-z_]+)$/.exec(error.message.trim())?.[1] ?? "";
    return { ok: false, error: KEY_ERRORS[code] ?? "Não foi possível criar a chave." };
  }
  revalidatePath("/profile");
  return { ok: true, data: { token: key.token, prefix: key.prefix } };
}

export async function revokeApiKeyAction(id: string): Promise<OrganizeResult> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "Chave inválida." };
  await getCurrentUser();
  const sb = await createClient();
  const { error } = await sb.rpc("revoke_api_key", { p_id: id });
  if (error) return { ok: false, error: "Não foi possível revogar a chave." };
  revalidatePath("/profile");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Importar transcrição pronta (TXT, SRT, VTT, JSON)
// ---------------------------------------------------------------------------
const importSchema = z.object({
  title: z.string().trim().min(1).max(200),
  startedAt: z.string().datetime({ offset: true }).nullable(),
  format: z.enum(["txt", "srt", "vtt", "json"]),
  content: z.string().min(1).max(5_000_000),
  analyze: z.boolean(),
});

export async function importTranscriptAction(
  input: z.input<typeof importSchema>,
): Promise<OrganizeResult<{ meetingId: string; segments: number; warnings: string[] }>> {
  const p = importSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Arquivo ou título inválido (máximo de 5 MB de texto)." };
  await getCurrentUser();
  const parsed = parseTranscript(p.data.content, p.data.format as ImportFormat);
  if (!parsed.segments.length) return { ok: false, error: "Não encontramos falas nesse arquivo." };
  const sb = await createClient();
  return attempt(async () => {
    const r = await importTranscript(sb, {
      title: p.data.title,
      startedAt: p.data.startedAt,
      format: p.data.format,
      segments: parsed.segments,
      analyze: p.data.analyze,
    });
    if (r.jobId) await dispatchJob(r.jobId).catch((e) => console.error("[import] dispatch", e));
    return { meetingId: r.meetingId, segments: r.segments, warnings: parsed.warnings };
  }, ["/meetings", "/dashboard"]);
}
