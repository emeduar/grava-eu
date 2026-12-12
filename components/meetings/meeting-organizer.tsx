"use client";

import { Archive, ArchiveRestore, Download, Star, Tag, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { bulkMeetingsAction, setMeetingTagsAction, updateMeetingAction, type OrganizeResult } from "@/lib/actions/organize";
import type { FolderNode, TagRef } from "@/lib/core/meetings";
import { BATCH_FORMATS } from "@/lib/export/batch-formats";
import { cn } from "@/lib/utils";
import { tagStyle } from "@/lib/tag-color";

const FORMAT_LABEL: Record<string, string> = { txt: "TXT", md: "Markdown", json: "JSON", csv: "CSV", srt: "SRT (legenda)", vtt: "VTT (legenda)" };

type Props = {
  meetingId: string;
  isOwner: boolean;
  hasTranscript: boolean;
  isFavorite: boolean;
  archived: boolean;
  folderId: string | null;
  tags: TagRef[];
  allFolders: FolderNode[];
  allTags: TagRef[];
};

/** Organizar a conversa aberta: favorito, pasta, etiquetas, arquivo, lixeira e exportar transcrição. */
export function MeetingOrganizer(p: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tagsOpen, setTagsOpen] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set(p.tags.map((t) => t.id)));

  function run(fn: () => Promise<OrganizeResult<unknown>>, msg: string, after?: () => void) {
    start(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(msg);
      after?.();
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {p.isOwner ? (
        <>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            aria-pressed={p.isFavorite}
            onClick={() => run(() => updateMeetingAction({ id: p.meetingId, isFavorite: !p.isFavorite }), p.isFavorite ? "Tirada dos favoritos." : "Adicionada aos favoritos.")}
          >
            <Star className={cn(p.isFavorite && "fill-amber-400 text-amber-500")} aria-hidden /> {p.isFavorite ? "Favorita" : "Favoritar"}
          </Button>
          <Select
            aria-label="Pasta"
            className="h-9 w-44"
            value={p.folderId ?? ""}
            disabled={pending}
            onChange={(e) => run(() => updateMeetingAction({ id: p.meetingId, folderId: e.target.value || null }), "Pasta atualizada.")}
          >
            <option value="">Sem pasta</option>
            {p.allFolders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.parentId ? `— ${f.name}` : f.name}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="ghost" disabled={pending || !p.allTags.length} onClick={() => setTagsOpen(true)} title={p.allTags.length ? undefined : "Crie etiquetas na página Conversas"}>
            <Tag aria-hidden /> Etiquetas
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => run(() => updateMeetingAction({ id: p.meetingId, archived: !p.archived }), p.archived ? "Conversa desarquivada." : "Conversa arquivada.")}
          >
            {p.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />} {p.archived ? "Desarquivar" : "Arquivar"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive"
            disabled={pending}
            onClick={() =>
              run(() => bulkMeetingsAction({ ids: [p.meetingId], action: { kind: "trash" } }), "Enviada para a lixeira. Você pode restaurar em até 30 dias.", () =>
                router.push("/meetings"),
              )
            }
          >
            <Trash2 aria-hidden /> Lixeira
          </Button>
        </>
      ) : null}
      {p.hasTranscript ? (
        <label className="flex items-center gap-1">
          <Download className="text-muted-foreground size-4" aria-hidden />
          <Select
            aria-label="Baixar a transcrição"
            className="h-9 w-48"
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              // Download pelo navegador (a rota devolve o arquivo como anexo)
              const a = document.createElement("a");
              a.href = `/meetings/export?format=${e.target.value}&ids=${p.meetingId}`;
              a.download = "";
              a.click();
            }}
          >
            <option value="">Baixar transcrição…</option>
            {BATCH_FORMATS.map((f) => (
              <option key={f} value={f}>
                {FORMAT_LABEL[f]}
              </option>
            ))}
          </Select>
        </label>
      ) : null}

      <Dialog
        open={tagsOpen}
        onOpenChange={(o) => {
          setTagsOpen(o);
          if (o) setChosen(new Set(p.tags.map((t) => t.id)));
        }}
      >
        <DialogContent title="Etiquetas desta conversa">
          <ul className="flex flex-wrap gap-2">
            {p.allTags.map((t) => {
              const on = chosen.has(t.id);
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    className={cn("rounded-full px-3 py-1 text-sm font-medium", on ? "ring-ring ring-2" : "opacity-60")}
                    style={tagStyle(t.colorIndex)}
                    onClick={() => {
                      const next = new Set(chosen);
                      if (on) next.delete(t.id);
                      else next.add(t.id);
                      setChosen(next);
                    }}
                  >
                    {t.name}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-5 flex justify-end">
            <Button disabled={pending} onClick={() => run(() => setMeetingTagsAction(p.meetingId, [...chosen]), "Etiquetas salvas.", () => setTagsOpen(false))}>
              Salvar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
