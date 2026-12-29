import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database";
import { recordEvent } from "@/lib/audit/record";
import type { ExportSegment } from "@/lib/transcript/formats";

/**
 * Camada de dados compartilhada pelo aplicativo, pela API REST e pelo MCP.
 * Recebe um cliente do Supabase autenticado como o usuário: o RLS do banco
 * decide o que cada um pode ver e alterar (spec 19.5: mesmas permissões).
 */
export type Sb = SupabaseClient<Database>;

export const MEETING_VIEWS = ["active", "favorites", "archived", "trash"] as const;
export type MeetingView = (typeof MEETING_VIEWS)[number];
export const MEETING_SORTS = ["recent", "oldest", "title", "longest", "relevance"] as const;
export type MeetingSort = (typeof MEETING_SORTS)[number];

export type MeetingFilters = {
  q?: string | null;
  view?: MeetingView;
  folderId?: string | "none" | null;
  tagId?: string | null;
  source?: string | null;
  status?: string | null;
  participant?: string | null;
  from?: string | null;
  to?: string | null;
  sort?: MeetingSort;
  limit?: number;
  offset?: number;
};

export type TagRef = { id: string; name: string; colorIndex: number };

export type MeetingListItem = {
  id: string;
  title: string;
  source: string;
  status: string;
  startedAt: string | null;
  createdAt: string;
  durationSeconds: number | null;
  isFavorite: boolean;
  archivedAt: string | null;
  deletedAt: string | null;
  folderId: string | null;
  isOwner: boolean;
  tags: TagRef[];
  snippet: { text: string; startSeconds: number } | null;
};

export type MeetingPage = { items: MeetingListItem[]; total: number; limit: number; offset: number; nextOffset: number | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export class CoreError extends Error {
  constructor(
    public code: "not_found" | "invalid" | "forbidden" | "conflict" | "failed",
    message: string,
  ) {
    super(message);
  }
}

/** Converte o código de erro das funções do banco em um erro conhecido. */
export function dbError(err: { message?: string; code?: string } | null, fallback = "Não foi possível concluir."): CoreError {
  const msg = (err?.message ?? "").trim();
  if (err?.code === "42501" || msg === "forbidden" || /permission denied|row-level security/i.test(msg))
    return new CoreError("forbidden", "Sem permissão para esta ação.");
  if (err?.code === "P0002" || msg === "not_found") return new CoreError("not_found", "Não encontrado.");
  if (err?.code === "23505") return new CoreError("conflict", "Já existe um item com esse nome.");
  if (err?.code === "22023" || err?.code === "22P02" || err?.code === "23514")
    return new CoreError("invalid", /^[a-z_]+$/.test(msg) ? msg : "Dados inválidos.");
  return new CoreError("failed", fallback);
}

const LIST_COLUMNS =
  "id, title, source, status, started_at, created_at, duration_seconds, is_favorite, archived_at, deleted_at, folder_id, owner_id, meeting_tags (tags (id, name, color_index))";

type Row = {
  id: string;
  title: string;
  source: string;
  status: string;
  started_at: string | null;
  created_at: string;
  duration_seconds: number | null;
  is_favorite: boolean;
  archived_at: string | null;
  deleted_at: string | null;
  folder_id: string | null;
  owner_id: string;
  meeting_tags?: { tags: { id: string; name: string; color_index: number } | null }[];
};

function toItem(r: Row, userId: string, snippet?: { text: string; startSeconds: number } | null): MeetingListItem {
  return {
    id: r.id,
    title: r.title,
    source: r.source,
    status: r.status,
    startedAt: r.started_at,
    createdAt: r.created_at,
    durationSeconds: r.duration_seconds,
    isFavorite: r.is_favorite,
    archivedAt: r.archived_at,
    deletedAt: r.deleted_at,
    folderId: r.folder_id,
    isOwner: r.owner_id === userId,
    tags: (r.meeting_tags ?? [])
      .map((mt) => mt.tags)
      .filter((t): t is NonNullable<typeof t> => Boolean(t))
      .map((t) => ({ id: t.id, name: t.name, colorIndex: t.color_index }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    snippet: snippet ?? null,
  };
}

/** Lista com busca global, filtros avançados, ordenação e paginação (spec 16). */
export async function listMeetings(sb: Sb, userId: string, f: MeetingFilters = {}): Promise<MeetingPage> {
  const limit = Math.min(Math.max(Math.trunc(f.limit ?? 30), 1), 100);
  const offset = Math.max(Math.trunc(f.offset ?? 0), 0);
  const view = f.view ?? "active";

  // Busca: o banco devolve as conversas que batem (título ou transcrição) com o melhor trecho
  let ranked: Map<string, { rank: number; snippet: { text: string; startSeconds: number } | null }> | null = null;
  const q = f.q?.trim();
  if (q && q.length >= 2 && view !== "trash") {
    const { data, error } = await sb.rpc("search_meetings", { p_query: q, p_limit: 200 });
    if (error) throw dbError(error, "Falha na busca.");
    ranked = new Map(
      (data ?? []).map((r) => [
        r.meeting_id,
        { rank: r.rank, snippet: r.snippet ? { text: r.snippet, startSeconds: Number(r.start_seconds ?? 0) } : null },
      ]),
    );
    if (ranked.size === 0) return { items: [], total: 0, limit, offset, nextOffset: null };
  }

  let select = LIST_COLUMNS;
  if (f.tagId) select += ", tag_filter:meeting_tags!inner (tag_id)";
  if (f.participant) select += ", speaker_filter:meeting_speakers!inner (participants!inner (name))";

  let query = sb.from("meetings").select(select, { count: "exact" });
  if (view === "trash") query = query.not("deleted_at", "is", null).eq("owner_id", userId);
  else {
    query = query.is("deleted_at", null);
    if (view === "archived") query = query.not("archived_at", "is", null);
    else if (!q) query = query.is("archived_at", null);
    if (view === "favorites") query = query.eq("is_favorite", true);
  }
  if (f.folderId === "none") query = query.is("folder_id", null);
  else if (isUuid(f.folderId)) {
    // Pasta inclui as subpastas
    const { data: subs } = await sb.from("folders").select("id").eq("parent_id", f.folderId);
    query = query.in("folder_id", [f.folderId, ...(subs ?? []).map((s) => s.id)]);
  }
  if (isUuid(f.tagId)) query = query.eq("tag_filter.tag_id", f.tagId);
  if (f.participant) query = query.ilike("speaker_filter.participants.name", `%${f.participant.replace(/[%_\\]/g, "\\$&")}%`);
  if (f.source) query = query.eq("source", f.source as Database["public"]["Enums"]["meeting_source"]);
  if (f.status) query = query.eq("status", f.status as Database["public"]["Enums"]["meeting_status"]);
  if (f.from) query = query.gte("created_at", f.from);
  if (f.to) query = query.lte("created_at", f.to);
  if (ranked) query = query.in("id", [...ranked.keys()]);

  const sort = f.sort ?? (ranked ? "relevance" : "recent");
  if (sort === "relevance" && ranked) {
    // A ordem por relevância é feita aqui; o banco devolve tudo o que bateu (até 200)
    const { data, error, count } = await query.order("created_at", { ascending: false }).limit(200);
    if (error) throw dbError(error, "Falha ao carregar conversas.");
    const rows = ((data ?? []) as unknown as Row[]).sort((a, b) => ranked!.get(b.id)!.rank - ranked!.get(a.id)!.rank);
    const page = rows.slice(offset, offset + limit);
    const total = count ?? rows.length;
    return {
      items: page.map((r) => toItem(r, userId, ranked!.get(r.id)?.snippet)),
      total,
      limit,
      offset,
      nextOffset: offset + limit < total ? offset + limit : null,
    };
  }
  if (sort === "oldest") query = query.order("created_at", { ascending: true });
  else if (sort === "title") query = query.order("title", { ascending: true });
  else if (sort === "longest") query = query.order("duration_seconds", { ascending: false, nullsFirst: false });
  else if (view === "trash") query = query.order("deleted_at", { ascending: false });
  else query = query.order("created_at", { ascending: false });

  const { data, error, count } = await query.range(offset, offset + limit - 1);
  if (error) throw dbError(error, "Falha ao carregar conversas.");
  const total = count ?? 0;
  return {
    items: ((data ?? []) as unknown as Row[]).map((r) => toItem(r, userId, ranked?.get(r.id)?.snippet)),
    total,
    limit,
    offset,
    nextOffset: offset + limit < total ? offset + limit : null,
  };
}

export type MeetingCore = MeetingListItem & {
  organizationId: string;
  recording: {
    id: string;
    kind: string;
    source: string;
    status: string;
    originalFilename: string | null;
    mimeType: string;
    sizeBytes: number;
    durationSeconds: number | null;
    sha256: string | null;
    recordedAt: string | null;
    importedAt: string;
    deviceLabel: string | null;
  } | null;
};

export async function getMeeting(sb: Sb, userId: string, id: string, opts: { includeTrash?: boolean } = {}): Promise<MeetingCore> {
  if (!isUuid(id)) throw new CoreError("not_found", "Conversa não encontrada.");
  let query = sb.from("meetings").select(`${LIST_COLUMNS}, organization_id`).eq("id", id);
  if (!opts.includeTrash) query = query.is("deleted_at", null);
  const { data, error } = await query.maybeSingle();
  if (error) throw dbError(error);
  if (!data) throw new CoreError("not_found", "Conversa não encontrada.");
  const row = data as unknown as Row & { organization_id: string };
  const { data: rec } = await sb
    .from("recordings")
    .select("id, kind, source, status, original_filename, mime_type, size_bytes, duration_seconds, sha256, recorded_at, imported_at, device_label")
    .eq("meeting_id", id)
    .is("deleted_at", null)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  return {
    ...toItem(row, userId),
    organizationId: row.organization_id,
    recording: rec
      ? {
          id: rec.id,
          kind: rec.kind,
          source: rec.source,
          status: rec.status,
          originalFilename: rec.original_filename,
          mimeType: rec.mime_type,
          sizeBytes: Number(rec.size_bytes),
          durationSeconds: rec.duration_seconds,
          sha256: rec.sha256,
          recordedAt: rec.recorded_at,
          importedAt: rec.imported_at,
          deviceLabel: rec.device_label,
        }
      : null,
  };
}

export type TranscriptData = {
  id: string;
  provider: string;
  model: string;
  language: string | null;
  isTest: boolean;
  createdAt: string;
  speakers: { id: string; name: string; participantId: string | null; company: string | null; roleTitle: string | null; talkSeconds: number; turns: number }[];
  segments: (ExportSegment & { id: string; speakerId: string | null; flags: string[] })[];
};

/** Transcrição atual com os nomes dos participantes (null = ainda não existe). */
export async function getTranscript(sb: Sb, meetingId: string): Promise<TranscriptData | null> {
  if (!isUuid(meetingId)) throw new CoreError("not_found", "Conversa não encontrada.");
  const { data: tr, error } = await sb
    .from("transcripts")
    .select("id, provider, model, language, is_test, created_at")
    .eq("meeting_id", meetingId)
    .eq("is_current", true)
    .maybeSingle();
  if (error) throw dbError(error);
  if (!tr) return null;
  const [{ data: speakers }, { data: segs }] = await Promise.all([
    sb
      .from("meeting_speakers")
      .select("id, label, merged_into, participant_id, participants (name, company, role_title)")
      .eq("meeting_id", meetingId)
      .order("created_at"),
    sb
      .from("transcript_segments")
      .select("id, start_seconds, end_seconds, speaker_id, text, flags")
      .eq("transcript_id", tr.id)
      .order("start_seconds")
      .order("created_at")
      .limit(20000),
  ]);
  const byId = new Map((speakers ?? []).map((s) => [s.id, s]));
  const resolve = (id: string | null) => {
    let s = id ? byId.get(id) : undefined;
    for (let i = 0; s?.merged_into && i < 10; i++) s = byId.get(s.merged_into) ?? s;
    return s;
  };
  const nameOf = (id: string | null) => {
    const s = resolve(id);
    return s?.participants?.name ?? s?.label ?? "Participante";
  };
  const stats = new Map<string, { talk: number; turns: number }>();
  const segments = (segs ?? []).map((s) => {
    const sp = resolve(s.speaker_id);
    const start = Number(s.start_seconds);
    const end = Number(s.end_seconds);
    if (sp) {
      const st = stats.get(sp.id) ?? { talk: 0, turns: 0 };
      st.talk += Math.max(0, end - start);
      st.turns += 1;
      stats.set(sp.id, st);
    }
    return { id: s.id, start, end, speaker: nameOf(s.speaker_id), speakerId: sp?.id ?? null, text: s.text, flags: s.flags ?? [] };
  });
  return {
    id: tr.id,
    provider: tr.provider,
    model: tr.model,
    language: tr.language,
    isTest: tr.is_test,
    createdAt: tr.created_at,
    speakers: (speakers ?? [])
      .filter((s) => !s.merged_into)
      .map((s) => ({
        id: s.id,
        name: s.participants?.name ?? s.label,
        participantId: s.participant_id,
        company: s.participants?.company ?? null,
        roleTitle: s.participants?.role_title ?? null,
        talkSeconds: Math.round(stats.get(s.id)?.talk ?? 0),
        turns: stats.get(s.id)?.turns ?? 0,
      })),
    segments,
  };
}

export async function getSummary(sb: Sb, meetingId: string) {
  if (!isUuid(meetingId)) throw new CoreError("not_found", "Conversa não encontrada.");
  const { data, error } = await sb
    .from("summaries")
    .select("id, version, provider, model, is_test, template, content, warnings, needs_review, created_at")
    .eq("meeting_id", meetingId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw dbError(error);
  return data
    ? {
        id: data.id,
        version: data.version,
        provider: data.provider,
        model: data.model,
        isTest: data.is_test,
        template: data.template,
        content: data.content,
        warnings: data.warnings,
        needsReview: data.needs_review,
        createdAt: data.created_at,
      }
    : null;
}

export async function getMinutes(sb: Sb, meetingId: string, version?: number) {
  if (!isUuid(meetingId)) throw new CoreError("not_found", "Conversa não encontrada.");
  const { data: m, error } = await sb.from("meeting_minutes").select("*").eq("meeting_id", meetingId).maybeSingle();
  if (error) throw dbError(error);
  if (!m) return null;
  const v = version && Number.isInteger(version) && version > 0 ? version : m.current_version;
  const { data: doc } = await sb
    .from("document_versions")
    .select("version, content_md, source, created_at")
    .eq("minutes_id", m.id)
    .eq("version", v)
    .maybeSingle();
  return {
    id: m.id,
    number: m.number,
    template: m.template,
    status: m.status,
    currentVersion: m.current_version,
    approvedVersion: m.approved_version,
    approvedAt: m.approved_at,
    needsReview: m.needs_review,
    isTest: m.is_test,
    version: doc?.version ?? null,
    markdown: doc?.content_md ?? null,
    updatedAt: doc?.created_at ?? m.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Alterações (spec 16): renomear, favoritar, arquivar, mover, etiquetar, lixeira
// ---------------------------------------------------------------------------

export type MeetingPatch = {
  title?: string;
  isFavorite?: boolean;
  archived?: boolean;
  folderId?: string | null;
  tagIds?: string[];
};

export async function updateMeeting(sb: Sb, userId: string, id: string, patch: MeetingPatch): Promise<void> {
  if (!isUuid(id)) throw new CoreError("not_found", "Conversa não encontrada.");
  const row: Database["public"]["Tables"]["meetings"]["Update"] = {};
  if (patch.title !== undefined) {
    const t = patch.title.trim();
    if (!t || t.length > 200) throw new CoreError("invalid", "O título precisa ter de 1 a 200 caracteres.");
    row.title = t;
  }
  if (patch.isFavorite !== undefined) row.is_favorite = patch.isFavorite;
  if (patch.archived !== undefined) row.archived_at = patch.archived ? new Date().toISOString() : null;
  if (patch.folderId !== undefined) {
    if (patch.folderId !== null && !isUuid(patch.folderId)) throw new CoreError("invalid", "Pasta inválida.");
    row.folder_id = patch.folderId;
  }
  if (Object.keys(row).length) {
    const { data: before } = await sb.from("meetings").select("title, folder_id").eq("id", id).maybeSingle();
    const { data, error } = await sb.from("meetings").update(row).eq("id", id).is("deleted_at", null).select("id, title");
    if (error) throw dbError(error);
    if (!data?.length) throw new CoreError("not_found", "Conversa não encontrada ou sem permissão para alterar.");
    const title = data[0].title;
    const base = { entityType: "meeting", entityId: id } as const;
    if (row.title !== undefined && row.title !== before?.title)
      await recordEvent(sb, { ...base, action: "meeting.renamed", metadata: { from: before?.title ?? null, to: row.title } });
    if (row.is_favorite !== undefined) await recordEvent(sb, { ...base, action: "meeting.favorited", metadata: { value: row.is_favorite, title } });
    if (patch.archived !== undefined) await recordEvent(sb, { ...base, action: "meeting.archived", metadata: { value: patch.archived, title } });
    if (row.folder_id !== undefined && row.folder_id !== before?.folder_id)
      await recordEvent(sb, { ...base, action: "meeting.moved", metadata: { title, folder: await folderName(sb, row.folder_id) } });
  }
  if (patch.tagIds) await setMeetingTags(sb, userId, id, patch.tagIds);
}

async function folderName(sb: Sb, folderId: string | null | undefined): Promise<string | null> {
  if (!folderId) return null;
  const { data } = await sb.from("folders").select("name").eq("id", folderId).maybeSingle();
  return data?.name ?? null;
}

export async function setMeetingTags(sb: Sb, userId: string, meetingId: string, tagIds: string[]) {
  const ids = [...new Set(tagIds)];
  if (ids.some((t) => !isUuid(t))) throw new CoreError("invalid", "Etiqueta inválida.");
  const { data: owned } = await sb.from("meetings").select("id").eq("id", meetingId).eq("owner_id", userId).maybeSingle();
  if (!owned) throw new CoreError("forbidden", "Só o dono organiza a conversa.");
  const { data: current } = await sb.from("meeting_tags").select("tag_id").eq("meeting_id", meetingId);
  const have = new Set((current ?? []).map((c) => c.tag_id));
  const add = ids.filter((t) => !have.has(t));
  const remove = [...have].filter((t) => !ids.includes(t));
  if (add.length) {
    const { error } = await sb.from("meeting_tags").insert(add.map((tag_id) => ({ meeting_id: meetingId, tag_id })));
    if (error) throw dbError(error);
  }
  if (remove.length) {
    const { error } = await sb.from("meeting_tags").delete().eq("meeting_id", meetingId).in("tag_id", remove);
    if (error) throw dbError(error);
  }
  if (add.length || remove.length) {
    const { data: m } = await sb.from("meetings").select("title").eq("id", meetingId).maybeSingle();
    await recordEvent(sb, {
      action: "meeting.tags_changed",
      entityType: "meeting",
      entityId: meetingId,
      metadata: { title: m?.title ?? null, added: add.length, removed: remove.length },
    });
  }
}

export type BulkAction =
  | { kind: "favorite"; value: boolean }
  | { kind: "archive"; value: boolean }
  | { kind: "move"; folderId: string | null }
  | { kind: "tag"; tagId: string; value: boolean }
  | { kind: "trash" }
  | { kind: "restore" }
  | { kind: "purge" };

/** Ações em lote (seleção múltipla). Devolve quantas conversas mudaram. */
export async function bulkMeetings(sb: Sb, userId: string, ids: string[], action: BulkAction): Promise<number> {
  const list = [...new Set(ids)].filter(isUuid).slice(0, 200);
  if (!list.length) throw new CoreError("invalid", "Selecione ao menos uma conversa.");
  const now = new Date().toISOString();
  const update = async (
    row: Database["public"]["Tables"]["meetings"]["Update"],
    trashed: boolean,
    audit: { action: string; metadata?: Record<string, Json> },
  ) => {
    let q = sb.from("meetings").update(row).in("id", list).eq("owner_id", userId);
    q = trashed ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
    const { data, error } = await q.select("id, title");
    if (error) throw dbError(error);
    const changed = data ?? [];
    if (changed.length) {
      await recordEvent(sb, {
        action: audit.action,
        entityType: "meeting",
        entityId: changed.length === 1 ? changed[0].id : null,
        metadata: { ...audit.metadata, count: changed.length, titles: changed.map((m) => m.title) },
      });
    }
    return changed.length;
  };
  switch (action.kind) {
    case "favorite":
      return update({ is_favorite: action.value }, false, { action: "meeting.favorited", metadata: { value: action.value } });
    case "archive":
      return update({ archived_at: action.value ? now : null }, false, { action: "meeting.archived", metadata: { value: action.value } });
    case "move":
      if (action.folderId !== null && !isUuid(action.folderId)) throw new CoreError("invalid", "Pasta inválida.");
      return update({ folder_id: action.folderId }, false, { action: "meeting.moved", metadata: { folder: await folderName(sb, action.folderId) } });
    case "trash":
      return update({ deleted_at: now }, false, { action: "meeting.trashed" });
    case "restore":
      return update({ deleted_at: null }, true, { action: "meeting.restored" });
    case "tag": {
      if (!isUuid(action.tagId)) throw new CoreError("invalid", "Etiqueta inválida.");
      const { data: mine } = await sb.from("meetings").select("id").in("id", list).eq("owner_id", userId).is("deleted_at", null);
      const owned = (mine ?? []).map((m) => m.id);
      if (!owned.length) return 0;
      if (action.value) {
        const { error } = await sb
          .from("meeting_tags")
          .upsert(owned.map((meeting_id) => ({ meeting_id, tag_id: action.tagId })), { onConflict: "meeting_id,tag_id", ignoreDuplicates: true });
        if (error) throw dbError(error);
      } else {
        const { error } = await sb.from("meeting_tags").delete().eq("tag_id", action.tagId).in("meeting_id", owned);
        if (error) throw dbError(error);
      }
      await recordEvent(sb, {
        action: "meeting.tags_changed",
        entityType: "meeting",
        entityId: owned.length === 1 ? owned[0] : null,
        metadata: { count: owned.length, added: action.value ? 1 : 0, removed: action.value ? 0 : 1 },
      });
      return owned.length;
    }
    case "purge":
      return purgeMeetings(sb, list);
  }
}

/** Exclusão definitiva (só para o que está na lixeira): apaga arquivos e depois os dados. */
export async function purgeMeetings(sb: Sb, ids: string[]): Promise<number> {
  const { data: paths, error } = await sb.rpc("trash_storage_paths", { p_ids: ids });
  if (error) throw dbError(error);
  const files = (paths ?? []) as string[];
  for (let i = 0; i < files.length; i += 100) {
    const { error: rmError } = await sb.storage.from("recordings").remove(files.slice(i, i + 100));
    if (rmError) throw new CoreError("failed", "Não foi possível apagar os arquivos de áudio. Tente de novo.");
  }
  const { data: count, error: purgeError } = await sb.rpc("purge_meetings", { p_ids: ids });
  if (purgeError) throw dbError(purgeError);
  return Number(count ?? 0);
}

/** Esvazia a lixeira do usuário: apaga para sempre tudo o que está nela. */
export async function emptyTrash(sb: Sb, userId: string): Promise<number> {
  let total = 0;
  for (let round = 0; round < 50; round++) {
    const { data, error } = await sb
      .from("meetings")
      .select("id")
      .eq("owner_id", userId)
      .not("deleted_at", "is", null)
      .limit(200);
    if (error) throw dbError(error);
    const ids = (data ?? []).map((m) => m.id);
    if (!ids.length) break;
    const n = await purgeMeetings(sb, ids);
    total += n;
    if (n === 0) break;
  }
  return total;
}

// ---------------------------------------------------------------------------
// Pastas e etiquetas
// ---------------------------------------------------------------------------

export type FolderNode = { id: string; name: string; parentId: string | null; count: number };

export async function listFolders(sb: Sb, userId: string): Promise<FolderNode[]> {
  const [{ data: folders, error }, { data: counts }] = await Promise.all([
    sb.from("folders").select("id, name, parent_id").eq("owner_id", userId).order("name"),
    sb.from("meetings").select("folder_id").eq("owner_id", userId).is("deleted_at", null).not("folder_id", "is", null).limit(5000),
  ]);
  if (error) throw dbError(error);
  const n = new Map<string, number>();
  for (const c of counts ?? []) if (c.folder_id) n.set(c.folder_id, (n.get(c.folder_id) ?? 0) + 1);
  return (folders ?? []).map((f) => ({ id: f.id, name: f.name, parentId: f.parent_id, count: n.get(f.id) ?? 0 }));
}

export async function createFolder(sb: Sb, organizationId: string, name: string, parentId: string | null): Promise<string> {
  const n = name.trim();
  if (!n || n.length > 80) throw new CoreError("invalid", "O nome da pasta precisa ter de 1 a 80 caracteres.");
  if (parentId !== null && !isUuid(parentId)) throw new CoreError("invalid", "Pasta inválida.");
  const { data, error } = await sb
    .from("folders")
    .insert({ organization_id: organizationId, name: n, parent_id: parentId })
    .select("id")
    .single();
  if (error) throw dbError(error);
  await recordEvent(sb, { action: "folder.created", entityType: "folder", entityId: data.id, organizationId, metadata: { name: n } });
  return data.id;
}

export async function renameFolder(sb: Sb, id: string, name: string) {
  const n = name.trim();
  if (!isUuid(id) || !n || n.length > 80) throw new CoreError("invalid", "Nome inválido.");
  const before = await folderName(sb, id);
  const { data, error } = await sb.from("folders").update({ name: n }).eq("id", id).select("id");
  if (error) throw dbError(error);
  if (data?.length && before !== n) await recordEvent(sb, { action: "folder.renamed", entityType: "folder", entityId: id, metadata: { from: before, to: n } });
}

/** Apagar a pasta não apaga as conversas: elas voltam para "Sem pasta". */
export async function deleteFolder(sb: Sb, id: string) {
  if (!isUuid(id)) throw new CoreError("invalid", "Pasta inválida.");
  const { data, error } = await sb.from("folders").delete().eq("id", id).select("name");
  if (error) throw dbError(error);
  if (data?.length) await recordEvent(sb, { action: "folder.deleted", entityType: "folder", entityId: id, metadata: { name: data[0].name } });
}

export async function listTags(sb: Sb, userId: string): Promise<(TagRef & { count: number })[]> {
  const { data, error } = await sb
    .from("tags")
    .select("id, name, color_index, meeting_tags (meeting_id)")
    .eq("owner_id", userId)
    .order("name");
  if (error) throw dbError(error);
  return (data ?? []).map((t) => ({ id: t.id, name: t.name, colorIndex: t.color_index, count: t.meeting_tags?.length ?? 0 }));
}

export async function createTag(sb: Sb, organizationId: string, name: string, colorIndex = 0): Promise<string> {
  const n = name.trim();
  if (!n || n.length > 40) throw new CoreError("invalid", "A etiqueta precisa ter de 1 a 40 caracteres.");
  const { data, error } = await sb
    .from("tags")
    .insert({ organization_id: organizationId, name: n, color_index: Math.min(Math.max(Math.trunc(colorIndex), 0), 11) })
    .select("id")
    .single();
  if (error) throw dbError(error);
  await recordEvent(sb, { action: "tag.created", entityType: "tag", entityId: data.id, organizationId, metadata: { name: n } });
  return data.id;
}

export async function deleteTag(sb: Sb, id: string) {
  if (!isUuid(id)) throw new CoreError("invalid", "Etiqueta inválida.");
  const { data, error } = await sb.from("tags").delete().eq("id", id).select("name");
  if (error) throw dbError(error);
  if (data?.length) await recordEvent(sb, { action: "tag.deleted", entityType: "tag", entityId: id, metadata: { name: data[0].name } });
}

// ---------------------------------------------------------------------------
// Importar transcrição pronta
// ---------------------------------------------------------------------------

export async function importTranscript(
  sb: Sb,
  input: {
    title: string;
    startedAt?: string | null;
    format: string;
    language?: string | null;
    segments: { start: number; end: number; speaker: string | null; text: string }[];
    analyze: boolean;
    template?: string | null;
  },
): Promise<{ meetingId: string; jobId: string | null; segments: number; speakers: number }> {
  if (!input.segments.length) throw new CoreError("invalid", "A transcrição está vazia.");
  const { data, error } = await sb.rpc("import_transcript", {
    p_title: input.title,
    p_started_at: input.startedAt ?? new Date().toISOString(),
    p_payload: { format: input.format, language: input.language ?? "pt-BR", segments: input.segments } as never,
    p_analyze: input.analyze,
    p_template: input.template ?? "formal",
  });
  if (error) throw dbError(error, "Não foi possível importar a transcrição.");
  const r = data as { meeting_id: string; job_id: string | null; segments: number; speakers: number };
  return { meetingId: r.meeting_id, jobId: r.job_id, segments: r.segments, speakers: r.speakers };
}
