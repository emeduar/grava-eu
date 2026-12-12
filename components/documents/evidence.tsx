"use client";

import { Quote } from "lucide-react";
import { Popover } from "radix-ui";
import { formatClock } from "@/lib/audio/recorder";
import { speakerColor } from "@/lib/speakers";
import { cn } from "@/lib/utils";
import { useDocs } from "./context";

/**
 * "Ver evidência" (spec 11.1 e critério 28.4 "consultar evidências"): mostra
 * os trechos originais que sustentam um item, com quem falou, quando, e
 * botões para ouvir ou abrir na transcrição.
 */
export function Evidence({
  ids,
  snapshot,
  className,
}: {
  ids?: string[];
  /** Cópia guardada na tarefa (se o trecho foi alterado depois). */
  snapshot?: { segment_id: string; start: number; end: number; text: string; speaker: string }[];
  className?: string;
}) {
  const { segmentById, speakerById, player, goTo } = useDocs();
  const items = (ids ?? snapshot?.map((s) => s.segment_id) ?? [])
    .map((id) => {
      const seg = segmentById.get(id);
      const snap = snapshot?.find((s) => s.segment_id === id);
      if (seg) {
        const sp = seg.speakerId ? speakerById.get(seg.speakerId) : undefined;
        return { id, start: seg.start, end: seg.end, text: seg.text, speaker: sp?.name ?? "—", color: sp?.colorIndex ?? 0 };
      }
      return snap
        ? { id, start: snap.start, end: snap.end, text: snap.text, speaker: snap.speaker, color: 0 }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  if (items.length === 0) {
    return <span className={cn("text-muted-foreground text-xs", className)}>Sem evidência</span>;
  }

  return (
    <Popover.Root>
      <Popover.Trigger
        className={cn(
          "text-primary hover:bg-primary/10 dark:text-accent inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-xs font-medium",
          className,
        )}
      >
        <Quote className="size-3.5" aria-hidden /> Ver evidência{items.length > 1 ? ` (${items.length})` : ""}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="bg-popover text-popover-foreground z-50 w-[min(92vw,26rem)] space-y-2 rounded-2xl border p-3 shadow-lg"
        >
          <p className="text-muted-foreground text-xs font-medium">Trechos originais da conversa</p>
          {items.map((it) => (
            <figure key={it.id} className="bg-muted/60 space-y-1.5 rounded-xl p-3 text-sm">
              <figcaption className="flex items-center gap-2 text-xs">
                <span className={cn("font-semibold", speakerColor(it.color).text)}>{it.speaker}</span>
                <span className="text-muted-foreground font-mono">{formatClock(it.start)}</span>
              </figcaption>
              <blockquote className="italic">“{it.text}”</blockquote>
              <div className="flex gap-3 text-xs">
                <button
                  type="button"
                  className="text-primary dark:text-accent font-medium hover:underline"
                  onClick={() => player.current?.playRange(it.start, it.end)}
                >
                  Ouvir trecho
                </button>
                {segmentById.has(it.id) ? (
                  <Popover.Close asChild>
                    <button
                      type="button"
                      className="text-primary dark:text-accent font-medium hover:underline"
                      onClick={() => goTo("transcricao", it.id)}
                    >
                      Abrir na transcrição
                    </button>
                  </Popover.Close>
                ) : null}
              </div>
            </figure>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
