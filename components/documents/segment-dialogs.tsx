"use client";

import { Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { editSegmentText, mergeSpeakers, reassignSegment, splitSegment, undoSpeakerChange } from "@/lib/actions/documents";
import type { Segment, Speaker } from "@/lib/data/documents";
import { speakerColor } from "@/lib/speakers";
import { cn } from "@/lib/utils";
import { errorMessage, useDocs } from "./context";

const NEW = "__new__";

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  function exec(fn: () => Promise<{ ok: boolean; error?: string }>, success: string, done: () => void) {
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        toast.error(errorMessage(res.error ?? ""));
        return;
      }
      toast.success(success);
      done();
      router.refresh();
    });
  }
  return { pending, exec };
}

function SpeakerOptions({ speakers, exclude, allowNew }: { speakers: Speaker[]; exclude?: string | null; allowNew?: boolean }) {
  return (
    <>
      {speakers
        .filter((s) => s.id !== exclude)
        .map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      {allowNew ? <option value={NEW}>Outra pessoa (nova voz)</option> : null}
    </>
  );
}

/** Alterar o responsável por uma fala, ou separá-la como outra pessoa. */
export function ReassignDialog({ segment, onClose }: { segment: Segment; onClose: () => void }) {
  const { meetingId, docs } = useDocs();
  const [target, setTarget] = useState<string>(docs.speakers.find((s) => s.id !== segment.speakerId)?.id ?? NEW);
  const { pending, exec } = useAction();
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title="Alterar quem falou" description="Só esta fala muda de pessoa.">
        <p className="bg-muted/60 mb-4 rounded-xl p-3 text-sm italic">“{segment.text}”</p>
        <Label htmlFor="reassign-target">Quem falou</Label>
        <Select id="reassign-target" className="mt-1.5" value={target} onChange={(e) => setTarget(e.target.value)}>
          <SpeakerOptions speakers={docs.speakers} exclude={segment.speakerId} allowNew />
        </Select>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              exec(
                () => reassignSegment(meetingId, segment.id, target === NEW ? null : target),
                target === NEW ? "Fala separada como outra pessoa." : "Fala atualizada.",
                onClose,
              )
            }
          >
            Confirmar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Dividir uma fala entre duas pessoas: tocar na palavra onde a segunda pessoa começa. */
export function SplitDialog({ segment, onClose }: { segment: Segment; onClose: () => void }) {
  const { meetingId, docs, speakerById } = useDocs();
  const words = segment.text.split(/(\s+)/);
  const [cut, setCut] = useState<number | null>(null); // índice no array words
  const [target, setTarget] = useState<string>(docs.speakers.find((s) => s.id !== segment.speakerId)?.id ?? NEW);
  const { pending, exec } = useAction();
  const charIndex = cut === null ? 0 : words.slice(0, cut).join("").length;
  const first = speakerById.get(segment.speakerId ?? "");
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title="Dividir fala entre duas pessoas" description="Toque na palavra em que a segunda pessoa começa a falar.">
        <p className="bg-muted/60 rounded-xl p-3 text-sm leading-8">
          {words.map((w, i) =>
            /^\s+$/.test(w) ? (
              <span key={i}>{w}</span>
            ) : (
              <button
                key={i}
                type="button"
                disabled={i === 0}
                onClick={() => setCut(i)}
                className={cn(
                  "rounded px-0.5 hover:bg-accent/60",
                  cut !== null && i >= cut && "bg-accent/50 dark:bg-accent/30",
                  cut === i && "ring-primary ring-2",
                )}
              >
                {w}
              </button>
            ),
          )}
        </p>
        <p className="text-muted-foreground mt-2 text-xs">
          Primeira parte: {first?.name ?? "—"}. A parte destacada vai para a pessoa escolhida abaixo.
        </p>
        <Label htmlFor="split-target" className="mt-4 block">
          Quem disse a segunda parte
        </Label>
        <Select id="split-target" className="mt-1.5" value={target} onChange={(e) => setTarget(e.target.value)}>
          <SpeakerOptions speakers={docs.speakers} exclude={segment.speakerId} allowNew />
        </Select>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={pending || cut === null}
            onClick={() =>
              exec(
                () => splitSegment(meetingId, segment.id, charIndex, target === NEW ? null : target),
                "Fala dividida.",
                onClose,
              )
            }
          >
            Dividir
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Corrigir o texto de uma fala (spec 7 "edição manual"). */
export function EditTextDialog({ segment, onClose }: { segment: Segment; onClose: () => void }) {
  const { meetingId } = useDocs();
  const [text, setText] = useState(segment.text);
  const { pending, exec } = useAction();
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title="Corrigir texto da fala">
        <Label htmlFor="seg-text" className="sr-only">
          Texto da fala
        </Label>
        <Textarea id="seg-text" rows={5} value={text} maxLength={20000} onChange={(e) => setText(e.target.value)} />
        <p className="text-muted-foreground mt-2 text-xs">
          Escreva só o que foi dito. Se não der para entender, use [Trecho inaudível].
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={pending || !text.trim() || text === segment.text}
            onClick={() => exec(() => editSegmentText(meetingId, segment.id, text), "Texto corrigido.", onClose)}
          >
            Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Unificar participantes duplicados (duas vozes que são a mesma pessoa). */
export function MergeDialog({ speaker, onClose }: { speaker: Speaker; onClose: () => void }) {
  const { meetingId, docs } = useDocs();
  const others = docs.speakers.filter((s) => s.id !== speaker.id);
  const [target, setTarget] = useState(others[0]?.id ?? "");
  const { pending, exec } = useAction();
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        title="Unificar participantes"
        description={`Todas as falas de "${speaker.name}" passam para a pessoa escolhida.`}
      >
        <Label htmlFor="merge-target">É a mesma pessoa que</Label>
        <Select id="merge-target" className="mt-1.5" value={target} onChange={(e) => setTarget(e.target.value)}>
          <SpeakerOptions speakers={others} />
        </Select>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={pending || !target}
            onClick={() => exec(() => mergeSpeakers(meetingId, speaker.id, target), "Participantes unificados.", onClose)}
          >
            Unificar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const ACTION_LABEL: Record<string, string> = {
  identify_voice: "Identificação",
  identify_segment: "Identificação de uma fala",
  identify_from_here: "Identificação daqui em diante",
  reassign: "Responsável alterado",
  separate: "Fala separada",
  merge: "Unificação",
  split: "Fala dividida",
  edit_text: "Texto corrigido",
  undo: "Desfeito",
};

/** Histórico de alterações com data, hora, usuário, valor anterior e novo (spec 9). */
export function HistoryDialog({ open, onOpenChange, timeZone }: { open: boolean; onOpenChange: (v: boolean) => void; timeZone: string }) {
  const { meetingId, docs, canEdit } = useDocs();
  const { pending, exec } = useAction();
  const latestActive = docs.changes.find((c) => !c.undoneAt && c.action !== "undo" && c.action !== "edit_text");
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Histórico de alterações" description="Correções de participantes e da transcrição.">
        {docs.changes.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhuma alteração ainda.</p>
        ) : (
          <ol className="space-y-3">
            {docs.changes.map((c) => (
              <li key={c.id} className={cn("rounded-xl border p-3 text-sm", c.undoneAt && c.action !== "undo" && "opacity-60")}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{ACTION_LABEL[c.action] ?? c.action}</span>
                  <span className="text-muted-foreground text-xs">
                    {fmt.format(new Date(c.createdAt))}
                    {c.userName ? ` · ${c.userName}` : ""}
                  </span>
                </div>
                <p className="mt-1">{c.description}</p>
                {c.oldValue || c.newValue ? (
                  <p className="text-muted-foreground mt-1 text-xs">
                    Antes: {c.oldValue ?? "—"} · Depois: {c.newValue ?? "—"}
                  </p>
                ) : null}
                {c.undoneAt && c.action !== "undo" ? <p className="text-muted-foreground mt-1 text-xs">Desfeita</p> : null}
                {canEdit && latestActive?.id === c.id ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    disabled={pending}
                    onClick={() => exec(() => undoSpeakerChange(meetingId, c.id), "Alteração desfeita.", () => {})}
                  >
                    <Undo2 aria-hidden /> Desfazer
                  </Button>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function SpeakerDot({ index, className }: { index: number; className?: string }) {
  return <span className={cn("inline-block size-2.5 shrink-0 rounded-full", speakerColor(index).dot, className)} aria-hidden />;
}
