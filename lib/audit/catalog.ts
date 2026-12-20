/**
 * Catálogo do Histórico: traduz cada ação gravada em `audit_logs` para uma
 * frase em português e diz se ela é criação, alteração, exclusão ou acesso.
 * Puro (sem banco), para poder ser testado e usado no servidor e no cliente.
 */

export type HistoryKind = "created" | "changed" | "deleted" | "access" | "other";

export const HISTORY_FILTERS = ["all", "changed", "deleted"] as const;
export type HistoryFilter = (typeof HISTORY_FILTERS)[number];

export const HISTORY_FILTER_LABEL: Record<HistoryFilter, string> = {
  all: "Tudo",
  changed: "Alterações",
  deleted: "Exclusões",
};

export const HISTORY_KIND_LABEL: Record<HistoryKind, string> = {
  created: "Criação",
  changed: "Alteração",
  deleted: "Exclusão",
  access: "Acesso",
  other: "Outro",
};

type Meta = Record<string, unknown>;
type Def = { kind: HistoryKind; text: (m: Meta) => string };

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const quote = (v: unknown, fallback: string) => {
  const s = str(v);
  return s ? `“${s}”` : fallback;
};
/** " “X”" ou "" — para nomes opcionais no meio da frase. */
const named = (v: unknown) => (str(v) ? ` “${str(v)}”` : "");

/** "a conversa “X”" para uma, "3 conversas" para várias. */
function meetings(m: Meta): string {
  const count = num(m.count) ?? 1;
  const titles = Array.isArray(m.titles) ? m.titles.filter((t): t is string => typeof t === "string" && !!t.trim()) : [];
  if (count !== 1) return `${count} conversas`;
  const t = titles[0] ?? str(m.title);
  return t ? `a conversa “${t}”` : "uma conversa";
}

const FIELD_LABEL: Record<string, string> = {
  title: "título",
  description: "descrição",
  assignee_name: "responsável",
  status: "status",
  priority: "prioridade",
  due_at: "prazo",
  notes: "observações",
};

function fields(m: Meta): string {
  const list = Array.isArray(m.fields) ? m.fields.filter((f): f is string => typeof f === "string") : [];
  const names = [...new Set(list.map((f) => FIELD_LABEL[f] ?? f))];
  return names.length ? ` (${names.join(", ")})` : "";
}

const CATALOG: Record<string, Def> = {
  // Conversas
  "meeting.renamed": { kind: "changed", text: (m) => `Renomeou a conversa${named(m.from)} para ${quote(m.to, "um novo nome")}` },
  "meeting.favorited": { kind: "changed", text: (m) => (m.value === false ? `Tirou dos favoritos ${meetings(m)}` : `Marcou como favorita ${meetings(m)}`) },
  "meeting.archived": { kind: "changed", text: (m) => (m.value === false ? `Desarquivou ${meetings(m)}` : `Arquivou ${meetings(m)}`) },
  "meeting.moved": { kind: "changed", text: (m) => (str(m.folder) ? `Moveu ${meetings(m)} para a pasta “${str(m.folder)}”` : `Tirou ${meetings(m)} da pasta`) },
  "meeting.mode_changed": { kind: "changed", text: (m) => `Mudou o tipo da gravação para ${m.to === "ideas" ? "Ideias" : "Reunião"}` },
  "meeting.tags_changed": { kind: "changed", text: (m) => `Mudou as etiquetas de ${meetings(m)}` },
  "meeting.trashed": { kind: "deleted", text: (m) => `Mandou para a lixeira ${meetings(m)}` },
  "meeting.restored": { kind: "changed", text: (m) => `Restaurou da lixeira ${meetings(m)}` },
  "meeting.purged": { kind: "deleted", text: (m) => `Excluiu de vez ${meetings(m)}, com os arquivos de áudio` },
  "meeting.shared": { kind: "changed", text: (m) => `Compartilhou uma conversa ${m.permission === "editor" ? "com permissão para editar" : "só para ver"}` },
  "meeting.share_revoked": { kind: "deleted", text: () => "Tirou o acesso de uma pessoa a uma conversa" },
  "meeting.link_created": { kind: "created", text: (m) => `Criou um link público${num(m.days) ? ` válido por ${num(m.days)} dias` : ""}` },
  "meeting.link_revoked": { kind: "deleted", text: () => "Desativou um link público" },
  "location.saved": { kind: "changed", text: () => "Salvou o local de uma conversa" },
  "location.removed": { kind: "deleted", text: () => "Apagou o local de uma conversa" },

  // Gravação e importação
  "recording.registered": { kind: "created", text: () => "Começou uma gravação" },
  "import.registered": { kind: "created", text: () => "Importou um arquivo de áudio ou vídeo" },
  "upload.completed": { kind: "created", text: () => "Terminou de enviar um áudio" },
  "recording.discarded": { kind: "deleted", text: () => "Descartou uma gravação que não terminou de enviar" },
  "transcript.imported": { kind: "created", text: () => "Importou uma transcrição pronta" },
  "transcript.created": { kind: "created", text: () => "A transcrição de uma conversa ficou pronta" },
  "job.retried": { kind: "other", text: () => "Pediu para tentar de novo um processamento" },
  "analysis.requested": { kind: "created", text: () => "Pediu um novo resumo, ata e plano de ação" },

  // Transcrição e quem falou
  "segment.edited": { kind: "changed", text: (m) => `Corrigiu um trecho da transcrição${str(m.meeting_title) ? ` de “${str(m.meeting_title)}”` : ""}` },
  "segment.split": { kind: "changed", text: () => "Dividiu um trecho da transcrição em dois" },
  "speaker.identified": { kind: "changed", text: (m) => (str(m.name) ? `Identificou quem falou como “${str(m.name)}”` : "Identificou quem falou") },
  "speaker.reassigned": { kind: "changed", text: () => "Trocou quem falou em um trecho" },
  "speakers.merged": { kind: "changed", text: () => "Juntou duas vozes em uma só pessoa" },
  "speaker_change.undone": { kind: "changed", text: () => "Desfez uma mudança de quem falou" },

  // Ata
  "minutes.edited": { kind: "changed", text: (m) => `Editou a ata${num(m.version) ? ` (versão ${num(m.version)})` : ""}` },
  "minutes.approved": { kind: "changed", text: (m) => `Aprovou a ata${num(m.version) ? ` (versão ${num(m.version)})` : ""}` },
  "minutes.version_restored": { kind: "changed", text: (m) => `Voltou a ata para a versão ${num(m.version) ?? "anterior"}` },
  "minutes.settings_updated": { kind: "changed", text: () => "Mudou o cabeçalho ou o rodapé da ata" },

  // Tarefas
  "task.created": { kind: "created", text: (m) => `Criou a tarefa ${quote(m.title, "sem título")}` },
  "task.updated": { kind: "changed", text: (m) => `Alterou a tarefa ${quote(m.title, "sem título")}${fields(m)}` },
  "task.deleted": { kind: "deleted", text: (m) => `Excluiu a tarefa ${quote(m.title, "sem título")}` },

  // Pastas e etiquetas
  "folder.created": { kind: "created", text: (m) => `Criou a pasta${named(m.name)}` },
  "folder.renamed": { kind: "changed", text: (m) => `Renomeou a pasta${named(m.from)} para ${quote(m.to, "um novo nome")}` },
  "folder.deleted": { kind: "deleted", text: (m) => `Excluiu a pasta${named(m.name)} (as conversas foram para “Sem pasta”)` },
  "tag.created": { kind: "created", text: (m) => `Criou a etiqueta${named(m.name)}` },
  "tag.deleted": { kind: "deleted", text: (m) => `Excluiu a etiqueta${named(m.name)}` },

  // Conta
  "user.signed_up": { kind: "created", text: () => "Criou a conta no Grava Eu" },
  "onboarding.completed": { kind: "changed", text: () => "Terminou a configuração inicial" },
  "profile.updated": { kind: "changed", text: () => "Alterou o perfil" },
  "api_key.created": { kind: "created", text: () => "Criou uma chave de API" },
  "api_key.revoked": { kind: "deleted", text: () => "Revogou uma chave de API" },
};

/** Ações automáticas e de leitura: ficam no registro, mas não poluem o Histórico. */
export const HIDDEN_ACTIONS = [
  "api.request",
  "mcp.tool",
  "realtime.token_issued",
  "admin.overview_viewed",
  "admin.users_listed",
  "audit_logs.list",
] as const;

export type AuditEntry = {
  id: number | string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: unknown;
  created_at: string;
};

export type HistoryItem = {
  id: string;
  action: string;
  kind: HistoryKind;
  text: string;
  at: string;
  /** Link para abrir o item, quando ele ainda existe. */
  href: string | null;
};

function asMeta(v: unknown): Meta {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Meta) : {};
}

/** Frase e tipo de um registro. Ação desconhecida vira "Outro" com o código. */
export function describeAuditEntry(e: AuditEntry): HistoryItem {
  const m = asMeta(e.metadata);
  const def = CATALOG[e.action];
  const kind = def?.kind ?? "other";
  const text = def ? def.text(m) : `Ação registrada: ${e.action}`;
  return { id: String(e.id), action: e.action, kind, text, at: e.created_at, href: linkFor(e, m, kind) };
}

/** O item não existe mais (ou está na lixeira): não há o que abrir. */
const NO_LINK = new Set(["meeting.purged", "meeting.trashed", "recording.discarded", "folder.deleted", "tag.deleted"]);

function linkFor(e: AuditEntry, m: Meta, kind: HistoryKind): string | null {
  if (NO_LINK.has(e.action)) return null;
  const count = num(m.count);
  if (count !== null && count > 1) return null;
  if (e.entity_type === "meeting" && e.entity_id) return `/meetings/${e.entity_id}`;
  const meetingId = str(m.meeting_id);
  if (meetingId && (kind !== "deleted" || e.action === "task.deleted")) return `/meetings/${meetingId}`;
  return null;
}

/** Ações que entram em cada filtro (para o `in` da consulta). `null` = tudo menos as ocultas. */
export function actionsForFilter(filter: HistoryFilter): string[] | null {
  if (filter === "all") return null;
  return Object.entries(CATALOG)
    .filter(([, d]) => d.kind === filter)
    .map(([a]) => a);
}

export function parseHistoryFilter(v: unknown): HistoryFilter {
  return typeof v === "string" && (HISTORY_FILTERS as readonly string[]).includes(v) ? (v as HistoryFilter) : "all";
}

export const KNOWN_ACTIONS = Object.keys(CATALOG);

export type HistoryDay = { key: string; label: string; items: HistoryItem[] };

function dayKey(iso: string | Date, timeZone: string): string {
  // en-CA dá AAAA-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

/** Agrupa por dia no fuso da pessoa: "Hoje", "Ontem" ou "18 de dezembro de 2026". */
export function groupHistoryByDay(items: HistoryItem[], timeZone: string, now: Date = new Date()): HistoryDay[] {
  const today = dayKey(now, timeZone);
  const yesterday = dayKey(new Date(now.getTime() - 86_400_000), timeZone);
  const fmt = new Intl.DateTimeFormat("pt-BR", { timeZone, day: "numeric", month: "long", year: "numeric" });
  const days: HistoryDay[] = [];
  for (const item of items) {
    const key = dayKey(item.at, timeZone);
    let day = days.at(-1);
    if (!day || day.key !== key) {
      const label = key === today ? "Hoje" : key === yesterday ? "Ontem" : fmt.format(new Date(item.at));
      day = { key, label, items: [] };
      days.push(day);
    }
    day.items.push(item);
  }
  return days;
}
