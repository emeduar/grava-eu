"use client";

import {
  Archive,
  ArchiveRestore,
  Download,
  FileAudio,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  Inbox,
  Mic,
  NotebookPen,
  Pencil,
  Phone,
  Plus,
  Search,
  Star,
  Tag,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  bulkMeetingsAction,
  createFolderAction,
  createTagAction,
  deleteFolderAction,
  deleteTagAction,
  emptyTrashAction,
  renameFolderAction,
  type OrganizeResult,
} from "@/lib/actions/organize";
import type { BulkAction, FolderNode, MeetingListItem, MeetingPage, TagRef } from "@/lib/core/meetings";
import { BATCH_FORMATS, BATCH_LIMIT } from "@/lib/export/batch-formats";
import { MEETING_STATUS } from "@/lib/meeting-status";
import { filterHref, hasActiveFilters, PAGE_SIZE, type FilterParams } from "@/lib/meeting-filters";
import { tagStyle } from "@/lib/tag-color";
import { cn } from "@/lib/utils";

const SOURCE_ICON = { recording: Mic, upload: FileAudio, call_import: Phone, note: NotebookPen, transcript: FileText } as const;
const SOURCE_LABEL: Record<string, string> = {
  recording: "Gravação",
  upload: "Arquivo enviado",
  call_import: "Ligação",
  note: "Nota",
  transcript: "Transcrição importada",
};
const VIEWS = [
  { id: "active", label: "Todas", icon: Inbox },
  { id: "favorites", label: "Favoritas", icon: Star },
  { id: "archived", label: "Arquivadas", icon: Archive },
  { id: "trash", label: "Lixeira", icon: Trash2 },
] as const;
const FORMAT_LABEL: Record<string, string> = { txt: "Texto (TXT)", md: "Markdown (MD)", json: "JSON", csv: "Planilha (CSV)", srt: "Legenda (SRT)", vtt: "Legenda (VTT)" };


function describe(m: MeetingListItem, timeZone: string) {
  const date = new Date(m.startedAt ?? m.createdAt);
  const day = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone }).format(date);
  const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone }).format(date).replace(":", "h");
  const parts = [day, time];
  if (m.durationSeconds) parts.push(`${Math.max(1, Math.round(m.durationSeconds / 60))} min`);
  return parts.join(" · ");
}

function clock(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

type Props = { page: MeetingPage; folders: FolderNode[]; tags: (TagRef & { count: number })[]; params: FilterParams; timeZone: string };

export function MeetingsBrowser({ page, folders, tags, params, timeZone }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState(params.q ?? "");
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [purgeOne, setPurgeOne] = useState<MeetingListItem | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const view = params.view ?? "active";
  const inTrash = view === "trash";

  // Mudou a página ou o filtro: limpa a seleção e acompanha a busca da URL.
  // (ajuste de estado durante a renderização, sem efeito: https://react.dev/learn/you-might-not-need-an-effect)
  const listKey = page.items.map((i) => i.id).join(",");
  const [seen, setSeen] = useState({ listKey, q: params.q });
  if (seen.listKey !== listKey || seen.q !== params.q) {
    setSeen({ listKey, q: params.q });
    setSelected(new Set());
    setQ(params.q ?? "");
  }

  const go = (change: Partial<Record<keyof FilterParams, string | null>>) => router.push(filterHref(params, change));

  function run<T>(fn: () => Promise<OrganizeResult<T>>, ok: (d: T | undefined) => string, after?: (d: T | undefined) => void) {
    start(async () => {
      const r = await fn();
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(ok(r.data));
      after?.(r.data);
      router.refresh();
    });
  }

  const ids = [...selected];
  const bulk = (action: BulkAction, msg: (n: number) => string) =>
    run(
      () => bulkMeetingsAction({ ids, action }),
      (n) => msg(n ?? 0),
      () => setSelected(new Set()),
    );
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  const allOnPage = page.items.length > 0 && page.items.every((i) => selected.has(i.id));
  const ownedSelected = page.items.filter((i) => selected.has(i.id) && i.isOwner);
  const pageNumber = Math.floor(page.offset / PAGE_SIZE) + 1;
  const pages = Math.max(1, Math.ceil(page.total / PAGE_SIZE));
  const rootFolders = folders.filter((f) => !f.parentId);
  const folderName = (id: string | null) => folders.find((f) => f.id === id)?.name ?? null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      {/* --------------------------- Barra lateral --------------------------- */}
      <aside className="min-w-0 space-y-6" aria-label="Organização">
        <nav aria-label="Visões" className="flex gap-1 overflow-x-auto lg:flex-col">
          {VIEWS.map((v) => (
            <Link
              key={v.id}
              href={filterHref({}, { view: v.id })}
              aria-current={view === v.id ? "page" : undefined}
              className={cn(
                "hover:bg-muted flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm",
                view === v.id && "bg-secondary text-secondary-foreground font-medium",
              )}
            >
              <v.icon className="size-4" aria-hidden /> {v.label}
            </Link>
          ))}
        </nav>

        <FolderSection folders={folders} roots={rootFolders} params={params} run={run} />
        <TagSection tags={tags} params={params} run={run} />
      </aside>

      {/* ------------------------------ Lista ------------------------------ */}
      <section className="min-w-0 space-y-4" aria-label="Lista de conversas">
        <form
          role="search"
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: q.trim() || null, sort: null });
          }}
        >
          <div className="relative min-w-0 flex-1">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar no título e no que foi dito…"
              aria-label="Buscar conversas"
              className="pl-9"
            />
          </div>
          <Button type="submit" variant="secondary">
            Buscar
          </Button>
        </form>

        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Select aria-label="Origem" value={params.source ?? ""} onChange={(e) => go({ source: e.target.value || null })}>
            <option value="">Todas as origens</option>
            {Object.entries(SOURCE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Select aria-label="Situação" value={params.status ?? ""} onChange={(e) => go({ status: e.target.value || null })}>
            <option value="">Qualquer situação</option>
            {Object.entries(MEETING_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
          <Select aria-label="Ordenar" value={params.sort ?? (params.q ? "relevance" : "recent")} onChange={(e) => go({ sort: e.target.value })}>
            <option value="recent">Mais recentes</option>
            <option value="oldest">Mais antigas</option>
            <option value="title">Título (A–Z)</option>
            <option value="longest">Mais longas</option>
            {params.q ? <option value="relevance">Mais relevantes</option> : null}
          </Select>
          <ParticipantFilter value={params.person ?? ""} onApply={(v) => go({ person: v || null })} />
          <label className="col-span-1 flex min-w-0 items-center gap-2 text-[13px]">
            <span className="text-muted-foreground shrink-0">De</span>
            <Input className="min-w-0" type="date" value={params.from ?? ""} onChange={(e) => go({ from: e.target.value || null })} aria-label="Data inicial" />
          </label>
          <label className="col-span-1 flex min-w-0 items-center gap-2 text-[13px]">
            <span className="text-muted-foreground shrink-0">Até</span>
            <Input className="min-w-0" type="date" value={params.to ?? ""} onChange={(e) => go({ to: e.target.value || null })} aria-label="Data final" />
          </label>
          {hasActiveFilters(params) ? (
            <Button variant="ghost" className="col-span-2 justify-self-start" asChild>
              <Link href={filterHref({}, { view: view === "active" ? null : view })}>
                <X aria-hidden /> Limpar filtros
              </Link>
            </Button>
          ) : null}
        </div>

        <div className="text-muted-foreground flex items-center justify-between gap-3 text-[13px]">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="accent-primary size-4"
              checked={allOnPage}
              disabled={!page.items.length}
              onChange={(e) => setSelected(e.target.checked ? new Set(page.items.map((i) => i.id)) : new Set())}
            />
            Selecionar todas desta página
          </label>
          <span className="flex items-center gap-2">
            <span aria-live="polite">{plural(page.total, "conversa", "conversas")}</span>
            {inTrash && page.total > 0 ? (
              <Button size="sm" variant="destructive" disabled={pending} onClick={() => setConfirmEmpty(true)}>
                <Trash2 aria-hidden /> Esvaziar lixeira
              </Button>
            ) : null}
          </span>
        </div>

        {inTrash ? (
          <p className="bg-muted text-muted-foreground rounded-xl px-4 py-3 text-[13px]">
            Itens na lixeira são apagados para sempre depois de 30 dias. Você pode restaurá-los antes disso.
          </p>
        ) : null}

        {page.items.length === 0 ? (
          <EmptyState
            icon={inTrash ? Trash2 : Search}
            title={inTrash ? "A lixeira está vazia" : "Nada encontrado"}
            description={inTrash ? "O que você apagar fica aqui por 30 dias." : "Tente outras palavras ou limpe os filtros."}
          />
        ) : (
          <ul className="bg-card shadow-soft divide-y rounded-2xl border">
            {page.items.map((m) => {
              const Icon = SOURCE_ICON[m.source as keyof typeof SOURCE_ICON] ?? Mic;
              const checked = selected.has(m.id);
              const folder = folderName(m.folderId);
              return (
                <li key={m.id} className={cn("flex items-start gap-3 p-4", checked && "bg-secondary/40")}>
                  <input
                    type="checkbox"
                    className="accent-primary mt-3 size-4 shrink-0"
                    checked={checked}
                    aria-label={`Selecionar ${m.title}`}
                    onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(m.id);
                      else next.delete(m.id);
                      setSelected(next);
                    }}
                  />
                  <span className="bg-secondary text-primary grid size-10 shrink-0 place-items-center rounded-xl">
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    {inTrash ? (
                      <p className="truncate font-medium">{m.title}</p>
                    ) : (
                      <Link href={`/meetings/${m.id}`} prefetch={false} className="block truncate font-medium hover:underline">
                        {m.title}
                      </Link>
                    )}
                    <p className="text-muted-foreground text-[13px]">
                      {describe(m, timeZone)}
                      {folder ? ` · ${folder}` : ""}
                      {!m.isOwner ? " · compartilhada com você" : ""}
                    </p>
                    {m.snippet ? (
                      <p className="text-muted-foreground line-clamp-2 text-[13px]">
                        <span className="font-mono text-xs">{clock(m.snippet.startSeconds)}</span> “{m.snippet.text}”
                      </p>
                    ) : null}
                    {m.tags.length ? (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {m.tags.map((t) => (
                          <span key={t.id} className="rounded-full px-2 py-0.5 text-[11px] font-medium" style={tagStyle(t.colorIndex)}>
                            {t.name}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {m.status !== "ready" ? (
                      <Badge variant={MEETING_STATUS[m.status]?.tone ?? "outline"}>{MEETING_STATUS[m.status]?.label ?? m.status}</Badge>
                    ) : null}
                    {m.isOwner && !inTrash ? (
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        disabled={pending}
                        aria-label={m.isFavorite ? "Tirar dos favoritos" : "Favoritar"}
                        aria-pressed={m.isFavorite}
                        onClick={() =>
                          run(
                            () => bulkMeetingsAction({ ids: [m.id], action: { kind: "favorite", value: !m.isFavorite } }),
                            () => (m.isFavorite ? "Tirada dos favoritos." : "Adicionada aos favoritos."),
                          )
                        }
                      >
                        <Star className={cn("size-4", m.isFavorite && "fill-amber-400 text-amber-500")} aria-hidden />
                      </Button>
                    ) : null}
                    {m.isOwner && !inTrash ? (
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        disabled={pending}
                        aria-label={`Mandar “${m.title}” para a lixeira`}
                        title="Mandar para a lixeira"
                        onClick={() =>
                          run(
                            () => bulkMeetingsAction({ ids: [m.id], action: { kind: "trash" } }),
                            () => "Conversa enviada para a lixeira. Dá para restaurar em até 30 dias.",
                          )
                        }
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    ) : null}
                    {m.isOwner && inTrash ? (
                      <>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          disabled={pending}
                          aria-label={`Restaurar “${m.title}”`}
                          title="Restaurar"
                          onClick={() =>
                            run(
                              () => bulkMeetingsAction({ ids: [m.id], action: { kind: "restore" } }),
                              () => "Conversa restaurada.",
                            )
                          }
                        >
                          <Undo2 className="size-4" aria-hidden />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          disabled={pending}
                          aria-label={`Excluir “${m.title}” para sempre`}
                          title="Excluir para sempre"
                          onClick={() => setPurgeOne(m)}
                        >
                          <Trash2 className="text-destructive size-4" aria-hidden />
                        </Button>
                      </>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {pages > 1 ? (
          <nav className="flex items-center justify-between text-sm" aria-label="Páginas">
            {pageNumber > 1 ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={filterHref(params, { page: String(pageNumber - 1) })}>Anterior</Link>
              </Button>
            ) : (
              <span />
            )}
            <span className="text-muted-foreground">
              Página {pageNumber} de {pages}
            </span>
            {page.nextOffset !== null ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={filterHref(params, { page: String(pageNumber + 1) })}>Próxima</Link>
              </Button>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </section>

      {/* -------------------------- Ações em lote -------------------------- */}
      {selected.size > 0 ? (
        <div
          role="toolbar"
          aria-label="Ações para as conversas selecionadas"
          className="bg-card shadow-soft fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-40 flex flex-wrap items-center gap-1 rounded-2xl border p-2 md:inset-x-auto md:bottom-6 md:left-1/2 md:-translate-x-1/2"
        >
          <span className="px-2 text-sm font-medium">{plural(selected.size, "selecionada", "selecionadas")}</span>
          {inTrash ? (
            <>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => bulk({ kind: "restore" }, (n) => `${plural(n, "conversa restaurada", "conversas restauradas")}.`)}>
                <Undo2 aria-hidden /> Restaurar
              </Button>
              <Button size="sm" variant="destructive" disabled={pending} onClick={() => setConfirmPurge(true)}>
                <Trash2 aria-hidden /> Excluir para sempre
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => bulk({ kind: "favorite", value: true }, (n) => `${plural(n, "favoritada", "favoritadas")}.`)}>
                <Star aria-hidden /> Favoritar
              </Button>
              {view === "archived" ? (
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => bulk({ kind: "archive", value: false }, (n) => `${plural(n, "desarquivada", "desarquivadas")}.`)}>
                  <ArchiveRestore aria-hidden /> Desarquivar
                </Button>
              ) : (
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => bulk({ kind: "archive", value: true }, (n) => `${plural(n, "arquivada", "arquivadas")}.`)}>
                  <Archive aria-hidden /> Arquivar
                </Button>
              )}
              <label className="flex items-center gap-1">
                <FolderInput className="text-muted-foreground size-4" aria-hidden />
                <Select
                  aria-label="Mover para a pasta"
                  className="h-9 w-40"
                  value=""
                  disabled={pending}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    bulk({ kind: "move", folderId: v === "none" ? null : v }, (n) => `${plural(n, "conversa movida", "conversas movidas")}.`);
                  }}
                >
                  <option value="">Mover para…</option>
                  <option value="none">Sem pasta</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.parentId ? `— ${f.name}` : f.name}
                    </option>
                  ))}
                </Select>
              </label>
              {tags.length ? (
                <label className="flex items-center gap-1">
                  <Tag className="text-muted-foreground size-4" aria-hidden />
                  <Select
                    aria-label="Etiquetar"
                    className="h-9 w-40"
                    value=""
                    disabled={pending}
                    onChange={(e) => {
                      const [op, tagId] = e.target.value.split(":");
                      if (!tagId) return;
                      bulk({ kind: "tag", tagId, value: op === "add" }, (n) => (op === "add" ? `Etiqueta aplicada em ${n}.` : `Etiqueta tirada de ${n}.`));
                    }}
                  >
                    <option value="">Etiqueta…</option>
                    <optgroup label="Colocar">
                      {tags.map((t) => (
                        <option key={t.id} value={`add:${t.id}`}>
                          {t.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Tirar">
                      {tags.map((t) => (
                        <option key={t.id} value={`del:${t.id}`}>
                          {`Tirar “${t.name}”`}
                        </option>
                      ))}
                    </optgroup>
                  </Select>
                </label>
              ) : null}
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => setExportOpen(true)}>
                <Download aria-hidden /> Exportar
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive"
                disabled={pending || ownedSelected.length === 0}
                onClick={() => bulk({ kind: "trash" }, (n) => `${plural(n, "conversa enviada", "conversas enviadas")} para a lixeira.`)}
              >
                <Trash2 aria-hidden /> Lixeira
              </Button>
            </>
          )}
          <Button size="icon-sm" variant="ghost" aria-label="Limpar seleção" onClick={() => setSelected(new Set())}>
            <X aria-hidden />
          </Button>
        </div>
      ) : null}

      <Dialog open={confirmPurge} onOpenChange={setConfirmPurge}>
        <DialogContent
          title="Excluir para sempre?"
          description={`${plural(selected.size, "conversa será apagada", "conversas serão apagadas")} com áudio, transcrição, resumo e ata. Isso não pode ser desfeito.`}
        >
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmPurge(false)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => {
                setConfirmPurge(false);
                bulk({ kind: "purge" }, (n) => `${plural(n, "conversa excluída", "conversas excluídas")} para sempre.`);
              }}
            >
              Excluir para sempre
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmEmpty} onOpenChange={setConfirmEmpty}>
        <DialogContent
          title="Esvaziar a lixeira?"
          description={`${plural(page.total, "conversa será apagada", "conversas serão apagadas")} para sempre, com áudio, transcrição, resumo e ata. Isso não pode ser desfeito.`}
        >
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmEmpty(false)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => {
                setConfirmEmpty(false);
                run(
                  () => emptyTrashAction(),
                  (n) => `Lixeira esvaziada: ${plural(n ?? 0, "conversa excluída", "conversas excluídas")} para sempre.`,
                  () => setSelected(new Set()),
                );
              }}
            >
              Esvaziar lixeira
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={purgeOne !== null} onOpenChange={(o) => !o && setPurgeOne(null)}>
        <DialogContent
          title="Excluir para sempre?"
          description={`“${purgeOne?.title ?? ""}” será apagada com áudio, transcrição, resumo e ata. Isso não pode ser desfeito.`}
        >
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPurgeOne(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => {
                const target = purgeOne;
                setPurgeOne(null);
                if (target)
                  run(
                    () => bulkMeetingsAction({ ids: [target.id], action: { kind: "purge" } }),
                    () => "Conversa excluída para sempre.",
                  );
              }}
            >
              Excluir para sempre
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} ids={ids} />
    </div>
  );
}

function ParticipantFilter({ value, onApply }: { value: string; onApply: (v: string) => void }) {
  const [v, setV] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setV(value);
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onApply(v.trim());
      }}
    >
      <Input value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() !== value && onApply(v.trim())} placeholder="Participante" aria-label="Filtrar por participante" />
    </form>
  );
}

function ExportDialog({ open, onOpenChange, ids }: { open: boolean; onOpenChange: (o: boolean) => void; ids: string[] }) {
  const [format, setFormat] = useState<string>("txt");
  const tooMany = ids.length > BATCH_LIMIT;
  const href = `/meetings/export?format=${format}&ids=${ids.slice(0, BATCH_LIMIT).join(",")}`;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Exportar transcrições"
        description={ids.length > 1 ? "Você recebe um arquivo .zip com uma transcrição por conversa." : "Você recebe a transcrição no formato escolhido."}
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="export-format">Formato</Label>
            <Select id="export-format" value={format} onChange={(e) => setFormat(e.target.value)}>
              {BATCH_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {FORMAT_LABEL[f]}
                </option>
              ))}
            </Select>
          </div>
          {tooMany ? <p className="text-warning-foreground text-[13px]">Só as primeiras {BATCH_LIMIT} conversas entram neste pacote.</p> : null}
          <p className="text-muted-foreground text-[13px]">Conversas que ainda não têm transcrição ficam de fora.</p>
          <div className="flex justify-end">
            <Button asChild onClick={() => onOpenChange(false)}>
              <a href={href} download>
                <Download aria-hidden /> Baixar
              </a>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Runner = <T>(fn: () => Promise<OrganizeResult<T>>, ok: (d: T | undefined) => string, after?: (d: T | undefined) => void) => void;

function NameDialog({
  open,
  onOpenChange,
  title,
  label,
  initial = "",
  max,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  label: string;
  initial?: string;
  max: number;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setName(initial);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            onSave(name.trim());
            onOpenChange(false);
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="name-input">{label}</Label>
            <Input id="name-input" value={name} maxLength={max} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={!name.trim()}>
              Salvar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FolderSection({ folders, roots, params, run }: { folders: FolderNode[]; roots: FolderNode[]; params: FilterParams; run: Runner }) {
  const [creating, setCreating] = useState<{ parentId: string | null } | null>(null);
  const [renaming, setRenaming] = useState<FolderNode | null>(null);
  const [removing, setRemoving] = useState<FolderNode | null>(null);
  const active = params.folder;
  const item = (f: FolderNode, child = false) => (
    <li key={f.id} className="group flex items-center">
      <Link
        href={filterHref({ view: params.view }, { folder: f.id })}
        aria-current={active === f.id ? "page" : undefined}
        className={cn(
          "hover:bg-muted flex min-w-0 flex-1 items-center gap-2 rounded-xl px-3 py-1.5 text-sm",
          child && "pl-8",
          active === f.id && "bg-secondary font-medium",
        )}
      >
        <Folder className="size-4 shrink-0" aria-hidden />
        <span className="truncate">{f.name}</span>
        <span className="text-muted-foreground ml-auto text-xs">{f.count}</span>
      </Link>
      <div className="flex opacity-100 lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
        {!child ? (
          <Button size="icon-sm" variant="ghost" aria-label={`Nova subpasta em ${f.name}`} onClick={() => setCreating({ parentId: f.id })}>
            <Plus aria-hidden />
          </Button>
        ) : null}
        <Button size="icon-sm" variant="ghost" aria-label={`Renomear ${f.name}`} onClick={() => setRenaming(f)}>
          <Pencil aria-hidden />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label={`Apagar ${f.name}`} onClick={() => setRemoving(f)}>
          <Trash2 aria-hidden />
        </Button>
      </div>
    </li>
  );
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-3">
        <h2 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">Pastas</h2>
        <Button size="icon-sm" variant="ghost" aria-label="Nova pasta" onClick={() => setCreating({ parentId: null })}>
          <FolderPlus aria-hidden />
        </Button>
      </div>
      <ul className="space-y-0.5">
        <li>
          <Link
            href={filterHref({ view: params.view }, { folder: "none" })}
            aria-current={active === "none" ? "page" : undefined}
            className={cn("hover:bg-muted flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm", active === "none" && "bg-secondary font-medium")}
          >
            <Inbox className="size-4" aria-hidden /> Sem pasta
          </Link>
        </li>
        {roots.map((r) => [item(r), ...folders.filter((c) => c.parentId === r.id).map((c) => item(c, true))])}
      </ul>
      {!roots.length ? <p className="text-muted-foreground px-3 text-[13px]">Crie pastas por cliente, projeto ou assunto.</p> : null}

      <NameDialog
        open={creating !== null}
        onOpenChange={(o) => !o && setCreating(null)}
        title={creating?.parentId ? "Nova subpasta" : "Nova pasta"}
        label="Nome da pasta"
        max={80}
        onSave={(name) => {
          const parentId = creating?.parentId ?? null;
          run(() => createFolderAction(name, parentId), () => "Pasta criada.");
        }}
      />
      <NameDialog
        open={renaming !== null}
        onOpenChange={(o) => !o && setRenaming(null)}
        title="Renomear pasta"
        label="Novo nome"
        initial={renaming?.name ?? ""}
        max={80}
        onSave={(name) => {
          const id = renaming!.id;
          run(() => renameFolderAction(id, name), () => "Pasta renomeada.");
        }}
      />
      <Dialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent title={`Apagar a pasta "${removing?.name ?? ""}"?`} description="As conversas não são apagadas: elas voltam para “Sem pasta”. As subpastas também são removidas.">
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRemoving(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const id = removing!.id;
                setRemoving(null);
                run(() => deleteFolderAction(id), () => "Pasta apagada.");
              }}
            >
              Apagar pasta
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TagSection({ tags, params, run }: { tags: (TagRef & { count: number })[]; params: FilterParams; run: Runner }) {
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<TagRef | null>(null);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-3">
        <h2 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">Etiquetas</h2>
        <Button size="icon-sm" variant="ghost" aria-label="Nova etiqueta" onClick={() => setCreating(true)}>
          <Plus aria-hidden />
        </Button>
      </div>
      {tags.length ? (
        <ul className="flex flex-wrap gap-1.5 px-3">
          {tags.map((t) => (
            <li key={t.id} className="group flex items-center">
              <Link
                href={filterHref({ view: params.view }, { tag: t.id })}
                aria-current={params.tag === t.id ? "page" : undefined}
                className={cn("rounded-full px-2.5 py-1 text-xs font-medium", params.tag === t.id && "ring-ring ring-2")}
                style={tagStyle(t.colorIndex)}
              >
                {t.name} <span className="opacity-70">{t.count}</span>
              </Link>
              <button
                type="button"
                className="text-muted-foreground hover:text-destructive ml-0.5 rounded p-0.5 lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100"
                aria-label={`Apagar etiqueta ${t.name}`}
                onClick={() => setRemoving(t)}
              >
                <X className="size-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground px-3 text-[13px]">Use etiquetas como “cliente”, “decisão” ou “urgente”.</p>
      )}
      <NameDialog
        open={creating}
        onOpenChange={setCreating}
        title="Nova etiqueta"
        label="Nome da etiqueta"
        max={40}
        onSave={(name) => run(() => createTagAction(name, tags.length % 12), () => "Etiqueta criada.")}
      />
      <Dialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent title={`Apagar a etiqueta "${removing?.name ?? ""}"?`} description="Ela sai de todas as conversas. As conversas continuam onde estão.">
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRemoving(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const id = removing!.id;
                setRemoving(null);
                run(() => deleteTagAction(id), () => "Etiqueta apagada.");
              }}
            >
              Apagar etiqueta
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
