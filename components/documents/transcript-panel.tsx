"use client";

import { AlertTriangle, History, MoreHorizontal, Search, UserRoundSearch, Users } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatClock } from "@/lib/audio/recorder";
import type { Segment, Speaker } from "@/lib/data/documents";
import { activeSegmentIndex, formatSpeakingTime, speakerColor, speakerStats } from "@/lib/speakers";
import { cn } from "@/lib/utils";
import { useDocs } from "./context";
import { IdentifyDialog } from "./identify-dialog";
import { EditTextDialog, HistoryDialog, MergeDialog, ReassignDialog, SpeakerDot, SplitDialog } from "./segment-dialogs";

const FLAG_LABEL: Record<string, string> = {
  inaudible: "Trecho inaudível",
  overlap: "Falas sobrepostas",
  review: "Revisão necessária",
};

type Modal =
  | { kind: "identify"; speaker: Speaker; segment: Segment | null; scope?: "voice" | "segment" | "from_here" }
  | { kind: "reassign" | "split" | "edit"; segment: Segment }
  | { kind: "merge"; speaker: Speaker }
  | null;

function highlight(text: string, q: string) {
  if (!q) return text;
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
  return parts.map((p, i) =>
    p.toLowerCase() === q.toLowerCase() ? (
      <mark key={i} className="bg-accent text-accent-foreground rounded px-0.5">
        {p}
      </mark>
    ) : (
      p
    ),
  );
}

export function TranscriptPanel({
  currentTime,
  timeZone,
  focusSegmentId,
}: {
  currentTime: number;
  timeZone: string;
  focusSegmentId: string | null;
}) {
  const { docs, canEdit, speakerById, player } = useDocs();
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [history, setHistory] = useState(false);
  const [follow, setFollow] = useState(true);
  const listRef = useRef<HTMLOListElement>(null);

  const stats = useMemo(() => speakerStats(docs.segments), [docs.segments]);
  const active = activeSegmentIndex(docs.segments, currentTime);
  const q = query.trim();
  const shown = q ? docs.segments.filter((s) => s.text.toLowerCase().includes(q.toLowerCase())) : docs.segments;
  const unidentified = docs.speakers.filter((s) => !s.isIdentified).length;

  // Acompanha o áudio rolando até o trecho tocado
  useEffect(() => {
    if (!follow || active < 0 || q) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-seg="${docs.segments[active]?.id}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active, follow, q, docs.segments]);

  // Chegou de uma evidência: mostra e destaca o trecho
  useEffect(() => {
    if (!focusSegmentId) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-seg="${focusSegmentId}"]`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focusSegmentId]);

  if (!docs.transcript) return null;

  return (
    <div className="space-y-5">
      {/* Participantes e estatísticas (spec 8) */}
      <section aria-labelledby="people-title" className="bg-card shadow-soft space-y-4 rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="people-title" className="flex items-center gap-2 font-semibold">
            <Users className="size-4" aria-hidden /> Participantes
          </h2>
          <Button size="sm" variant="ghost" onClick={() => setHistory(true)}>
            <History aria-hidden /> Histórico
          </Button>
        </div>
        {unidentified > 0 && canEdit ? (
          <p className="text-muted-foreground text-sm">
            A separação de vozes é automática; os nomes não. Toque em <strong>Quem está falando?</strong> para dizer quem é
            cada pessoa.
          </p>
        ) : null}
        <ul className="grid gap-2 sm:grid-cols-2">
          {docs.speakers.map((s) => {
            const st = stats.get(s.id);
            const color = speakerColor(s.colorIndex);
            return (
              <li key={s.id} className={cn("rounded-xl border p-3", color.soft)}>
                <div className="flex items-start gap-2.5">
                  <SpeakerDot index={s.colorIndex} className="mt-1.5" />
                  <div className="min-w-0 flex-1">
                    <p className={cn("truncate font-medium", color.text)}>{s.name}</p>
                    <p className="text-muted-foreground text-xs">
                      {s.isIdentified
                        ? [s.roleTitle, s.company].filter(Boolean).join(" · ") || "Identificado"
                        : "Identificador provisório"}
                    </p>
                  </div>
                  <span className="text-lg font-semibold tabular-nums">{st?.percent ?? 0}%</span>
                </div>
                <div className="bg-background/70 mt-2 h-1.5 overflow-hidden rounded-full" aria-hidden>
                  <div className={cn("h-full rounded-full", color.dot)} style={{ width: `${st?.percent ?? 0}%` }} />
                </div>
                <p className="text-muted-foreground mt-1.5 text-xs">
                  {formatSpeakingTime(st?.seconds ?? 0)} de fala · {st?.turns ?? 0}{" "}
                  {st?.turns === 1 ? "intervenção" : "intervenções"}
                </p>
                {canEdit ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant={s.isIdentified ? "outline" : "default"}
                      onClick={() => setModal({ kind: "identify", speaker: s, segment: null })}
                    >
                      <UserRoundSearch aria-hidden /> {s.isIdentified ? "Corrigir" : "Quem está falando?"}
                    </Button>
                    {docs.speakers.length > 1 ? (
                      <Button size="sm" variant="ghost" onClick={() => setModal({ kind: "merge", speaker: s })}>
                        Unificar
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Transcrição (spec 7) */}
      <section aria-labelledby="transcript-title" className="bg-card shadow-soft space-y-4 rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="transcript-title" className="font-semibold">
            Transcrição
          </h2>
          <label className="text-muted-foreground flex items-center gap-2 text-sm">
            <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} className="accent-primary size-4" />
            Acompanhar o áudio
          </label>
        </div>
        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pesquisar palavras na conversa…"
            className="pl-9"
            aria-label="Pesquisar na transcrição"
          />
        </div>
        {q ? (
          <p className="text-muted-foreground text-sm" role="status">
            {shown.length} {shown.length === 1 ? "trecho encontrado" : "trechos encontrados"}
          </p>
        ) : null}

        <ol ref={listRef} className="space-y-1">
          {shown.map((seg) => {
            const sp = seg.speakerId ? speakerById.get(seg.speakerId) : undefined;
            const color = speakerColor(sp?.colorIndex ?? 0);
            const isActive = docs.segments[active]?.id === seg.id;
            const focused = focusSegmentId === seg.id;
            return (
              <li
                key={seg.id}
                data-seg={seg.id}
                className={cn(
                  "group -mx-2 flex gap-3 rounded-xl px-2 py-2.5 transition-colors",
                  isActive && "bg-accent/25 dark:bg-accent/10",
                  focused && "ring-primary ring-2 dark:ring-accent",
                )}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {canEdit && sp ? (
                      <button
                        type="button"
                        onClick={() => setModal({ kind: "identify", speaker: sp, segment: seg, scope: "voice" })}
                        className={cn("inline-flex items-center gap-1.5 rounded-lg text-sm font-semibold hover:underline", color.text)}
                        aria-label={`${sp.name}: quem está falando?`}
                      >
                        <SpeakerDot index={sp.colorIndex} />
                        {sp.name}
                      </button>
                    ) : (
                      <span className={cn("inline-flex items-center gap-1.5 text-sm font-semibold", color.text)}>
                        {sp ? <SpeakerDot index={sp.colorIndex} /> : null}
                        {sp?.name ?? "Sem identificação"}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => player.current?.seek(seg.start, true)}
                      className="text-muted-foreground hover:text-foreground font-mono text-xs tabular-nums hover:underline"
                      aria-label={`Ouvir a partir de ${formatClock(seg.start)}`}
                    >
                      {formatClock(seg.start)}
                    </button>
                    {seg.flags.map((f) => (
                      <Badge key={f} variant="warning" className="gap-1">
                        <AlertTriangle className="size-3" aria-hidden /> {FLAG_LABEL[f] ?? f}
                      </Badge>
                    ))}
                    {seg.confidence !== null && seg.confidence < 0.8 && !seg.flags.includes("review") ? (
                      <span className="text-muted-foreground text-xs">confiança {Math.round(seg.confidence * 100)}%</span>
                    ) : null}
                    {seg.edited ? <span className="text-muted-foreground text-xs">editado</span> : null}
                  </div>
                  <p className="text-[15px] leading-relaxed break-words">{highlight(seg.text, q)}</p>
                </div>
                {canEdit ? (
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                      <Button size="icon-sm" variant="ghost" aria-label="Mais opções desta fala" className="shrink-0">
                        <MoreHorizontal aria-hidden />
                      </Button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                      <DropdownMenu.Content
                        align="end"
                        className="bg-popover text-popover-foreground z-50 min-w-56 rounded-xl border p-1 text-sm shadow-lg"
                      >
                        {[
                          sp && { label: "Quem está falando? (só esta fala)", on: () => setModal({ kind: "identify", speaker: sp, segment: seg, scope: "segment" }) },
                          sp && { label: "Daqui em diante é outra pessoa", on: () => setModal({ kind: "identify", speaker: sp, segment: seg, scope: "from_here" }) },
                          { label: "Alterar quem falou", on: () => setModal({ kind: "reassign", segment: seg }) },
                          { label: "Dividir entre duas pessoas", on: () => setModal({ kind: "split", segment: seg }) },
                          { label: "Corrigir texto", on: () => setModal({ kind: "edit", segment: seg }) },
                          { label: "Ouvir este trecho", on: () => player.current?.playRange(seg.start, seg.end) },
                        ]
                          .filter((x): x is { label: string; on: () => void } => Boolean(x))
                          .map((x) => (
                            <DropdownMenu.Item
                              key={x.label}
                              onSelect={x.on}
                              className="data-[highlighted]:bg-muted cursor-pointer rounded-lg px-3 py-2 outline-none"
                            >
                              {x.label}
                            </DropdownMenu.Item>
                          ))}
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>

      {modal?.kind === "identify" ? (
        <IdentifyDialog
          key={`${modal.speaker.id}-${modal.segment?.id}-${modal.scope}`}
          open
          onOpenChange={(v) => !v && setModal(null)}
          speaker={modal.speaker}
          segment={modal.segment}
          defaultScope={modal.scope}
        />
      ) : null}
      {modal?.kind === "reassign" ? <ReassignDialog segment={modal.segment} onClose={() => setModal(null)} /> : null}
      {modal?.kind === "split" ? <SplitDialog segment={modal.segment} onClose={() => setModal(null)} /> : null}
      {modal?.kind === "edit" ? <EditTextDialog segment={modal.segment} onClose={() => setModal(null)} /> : null}
      {modal?.kind === "merge" ? <MergeDialog speaker={modal.speaker} onClose={() => setModal(null)} /> : null}
      <HistoryDialog open={history} onOpenChange={setHistory} timeZone={timeZone} />
    </div>
  );
}
