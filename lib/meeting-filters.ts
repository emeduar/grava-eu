/** Lê e escreve os filtros da lista de conversas na URL (puro, testável). */
import { MEETING_SORTS, MEETING_VIEWS, type MeetingFilters, type MeetingSort, type MeetingView } from "@/lib/core/meetings";

export const PAGE_SIZE = 30;

export type FilterParams = {
  q?: string;
  view?: MeetingView;
  folder?: string;
  tag?: string;
  source?: string;
  status?: string;
  person?: string;
  from?: string;
  to?: string;
  sort?: MeetingSort;
  page?: string;
};

const KEYS = ["q", "view", "folder", "tag", "source", "status", "person", "from", "to", "sort", "page"] as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function readFilterParams(sp: Record<string, string | string[] | undefined>): FilterParams {
  const out: FilterParams = {};
  for (const k of KEYS) {
    const raw = sp[k];
    const v = (Array.isArray(raw) ? raw[0] : raw)?.trim();
    if (!v) continue;
    if (k === "view" && !(MEETING_VIEWS as readonly string[]).includes(v)) continue;
    if (k === "sort" && !(MEETING_SORTS as readonly string[]).includes(v)) continue;
    if ((k === "from" || k === "to") && !DAY.test(v)) continue;
    (out as Record<string, string>)[k] = v.slice(0, 200);
  }
  return out;
}

/** Diferença do fuso para o UTC no formato "+HH:MM" (ex.: São Paulo → "-03:00"). */
export function zoneOffset(timeZone: string, at = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(at)
      .find((x) => x.type === "timeZoneName")?.value;
    const m = /GMT([+-]\d{2}:\d{2})/.exec(part ?? "");
    return m ? m[1] : "+00:00";
  } catch {
    return "-03:00";
  }
}

export function toMeetingFilters(p: FilterParams, timeZoneOffset = "-03:00"): MeetingFilters {
  const page = Math.max(1, Math.min(Number(p.page) || 1, 1000));
  return {
    q: p.q ?? null,
    view: p.view ?? "active",
    folderId: p.folder ?? null,
    tagId: p.tag ?? null,
    source: p.source ?? null,
    status: p.status ?? null,
    participant: p.person ?? null,
    from: p.from ? `${p.from}T00:00:00${timeZoneOffset}` : null,
    to: p.to ? `${p.to}T23:59:59${timeZoneOffset}` : null,
    sort: p.sort ?? (p.q ? "relevance" : "recent"),
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  };
}

/** Monta o endereço da lista trocando alguns filtros. Mudou filtro → volta para a página 1. */
export function filterHref(current: FilterParams, change: Partial<Record<keyof FilterParams, string | null>>): string {
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(current)) if (v) next[k] = v;
  for (const [k, v] of Object.entries(change)) {
    if (v) next[k] = v;
    else delete next[k];
  }
  if (!("page" in change)) delete next.page;
  if (next.view === "active") delete next.view;
  const qs = new URLSearchParams(next).toString();
  return qs ? `/meetings?${qs}` : "/meetings";
}

export function hasActiveFilters(p: FilterParams): boolean {
  return Boolean(p.q || p.folder || p.tag || p.source || p.status || p.person || p.from || p.to);
}
