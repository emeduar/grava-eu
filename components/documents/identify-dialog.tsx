"use client";

import { Play, UserCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { identifySpeaker } from "@/lib/actions/documents";
import { formatClock } from "@/lib/audio/recorder";
import type { Segment, Speaker } from "@/lib/data/documents";
import { speakerColor } from "@/lib/speakers";
import { cn } from "@/lib/utils";
import { errorMessage, useDocs } from "./context";

type Scope = "voice" | "segment" | "from_here";

/**
 * "Quem está falando?" (spec 9): ouvir o trecho, digitar o nome ou escolher
 * um participante existente, informar empresa, cargo e e-mail, e escolher se
 * vale só para esta fala, para todas as falas desta voz ou daqui em diante.
 */
export function IdentifyDialog({
  open,
  onOpenChange,
  speaker,
  segment,
  defaultScope = "voice",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  speaker: Speaker;
  segment: Segment | null;
  defaultScope?: Scope;
}) {
  const { meetingId, docs, player } = useDocs();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(speaker.isIdentified ? speaker.name : "");
  const [participantId, setParticipantId] = useState<string | null>(speaker.participantId);
  const [company, setCompany] = useState(speaker.company ?? "");
  const [roleTitle, setRoleTitle] = useState(speaker.roleTitle ?? "");
  const [email, setEmail] = useState(speaker.email ?? "");
  const [scope, setScope] = useState<Scope>(segment ? defaultScope : "voice");
  const color = speakerColor(speaker.colorIndex);

  const sample = segment ?? docs.segments.find((s) => s.speakerId === speaker.id) ?? null;
  const suggestions = useMemo(() => {
    const q = name.trim().toLowerCase();
    if (!q || participantId) return [];
    return docs.participants.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 5);
  }, [name, participantId, docs.participants]);

  function choose(p: (typeof docs.participants)[number]) {
    setParticipantId(p.id);
    setName(p.name);
    setCompany(p.company ?? "");
    setRoleTitle(p.roleTitle ?? "");
    setEmail(p.email ?? "");
  }

  function confirm(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await identifySpeaker({
        meetingId,
        speakerId: speaker.id,
        scope,
        segmentId: scope === "voice" ? null : (sample?.id ?? null),
        participantId,
        name: name.trim(),
        company,
        roleTitle,
        email,
      });
      if (!res.ok) {
        toast.error(errorMessage(res.error));
        return;
      }
      toast.success("Participante identificado. Transcrição, ata e tarefas atualizadas.");
      onOpenChange(false);
      router.refresh();
    });
  }

  const scopes: { value: Scope; label: string; hint: string; needsSegment: boolean }[] = [
    { value: "voice", label: "Aplicar em todas as falas desta voz", hint: "Recomendado", needsSegment: false },
    { value: "segment", label: "Aplicar somente nesta fala", hint: "", needsSegment: true },
    { value: "from_here", label: "Aplicar a partir deste momento", hint: "", needsSegment: true },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Identificar participante">
        <form onSubmit={confirm} className="space-y-4">
          <div className="flex items-center gap-2 font-medium">
            <span className={cn("size-3 rounded-full", color.dot)} aria-hidden />
            {speaker.name}
            {!speaker.isIdentified ? <span className="text-muted-foreground text-sm font-normal">(não identificado)</span> : null}
          </div>

          {sample ? (
            <div className="bg-muted/60 space-y-2 rounded-xl p-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => player.current?.playRange(sample.start, sample.end)}
              >
                <Play aria-hidden /> Ouvir trecho da voz
              </Button>
              <p className="text-muted-foreground font-mono text-xs">{formatClock(sample.start)}</p>
              <p className="text-sm italic">“{sample.text}”</p>
            </div>
          ) : null}

          <div className="relative space-y-1.5">
            <Label htmlFor="ident-name">Nome</Label>
            <Input
              id="ident-name"
              autoFocus
              value={name}
              maxLength={120}
              autoComplete="off"
              placeholder="Ex.: Mariana Silva"
              onChange={(e) => {
                setName(e.target.value);
                setParticipantId(null);
              }}
              aria-describedby="ident-name-hint"
            />
            <p id="ident-name-hint" className="text-muted-foreground text-xs">
              {participantId ? "Participante já cadastrado selecionado." : "Digite um nome novo ou escolha um participante da lista."}
            </p>
            {suggestions.length ? (
              <ul className="bg-popover absolute inset-x-0 top-[4.6rem] z-10 rounded-xl border p-1 shadow-lg" role="listbox" aria-label="Participantes cadastrados">
                {suggestions.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="hover:bg-muted w-full rounded-lg px-3 py-2 text-left text-sm"
                      onClick={() => choose(p)}
                    >
                      <span className="font-medium">{p.name}</span>
                      {p.company || p.roleTitle ? (
                        <span className="text-muted-foreground"> · {[p.roleTitle, p.company].filter(Boolean).join(", ")}</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ident-company">Empresa</Label>
              <Input id="ident-company" value={company} maxLength={120} onChange={(e) => setCompany(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ident-role">Cargo</Label>
              <Input id="ident-role" value={roleTitle} maxLength={120} onChange={(e) => setRoleTitle(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ident-email">E-mail (opcional)</Label>
            <Input id="ident-email" type="email" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} />
          </div>

          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">Onde aplicar</legend>
            {scopes
              .filter((s) => !s.needsSegment || sample)
              .map((s) => (
                <label
                  key={s.value}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm",
                    scope === s.value && "border-primary bg-primary/5 dark:border-accent",
                  )}
                >
                  <input
                    type="radio"
                    name="scope"
                    value={s.value}
                    checked={scope === s.value}
                    onChange={() => setScope(s.value)}
                    className="accent-primary size-4"
                  />
                  <span className="flex-1">{s.label}</span>
                  {s.hint ? <span className="text-muted-foreground text-xs">{s.hint}</span> : null}
                </label>
              ))}
          </fieldset>

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending || (!name.trim() && !participantId)}>
              <UserCheck aria-hidden /> Confirmar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
