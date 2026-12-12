"use client";

import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  CircleDashed,
  Clock,
  Loader2,
  NotebookPen,
  RotateCcw,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { AudioPlayer, type AudioPlayerHandle } from "@/components/meetings/audio-player";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { retryJob, saveNotes } from "@/lib/actions/uploads";
import { formatClock } from "@/lib/audio/recorder";
import type { MeetingDetail } from "@/lib/data/meetings";
import { isProcessingActive, JOB_LABEL, jobStatusText } from "@/lib/meeting-status";
import { cn } from "@/lib/utils";

function StepIcon({ status }: { status: string }) {
  if (status === "succeeded") return <CheckCircle2 className="text-success size-5" aria-hidden />;
  if (status === "running") return <Loader2 className="text-primary size-5 animate-spin" aria-hidden />;
  if (status === "failed") return <AlertTriangle className="text-destructive size-5" aria-hidden />;
  if (status === "awaiting_quota") return <Clock className="text-warning size-5" aria-hidden />;
  return <CircleDashed className="text-muted-foreground size-5" aria-hidden />;
}

export function MeetingWorkspace({ meeting }: { meeting: MeetingDetail }) {
  const router = useRouter();
  const player = useRef<AudioPlayerHandle>(null);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const active = isProcessingActive(meeting.jobs);

  // Atualiza sozinho enquanto o áudio está sendo preparado
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => router.refresh(), 4000);
    return () => window.clearInterval(t);
  }, [active, router]);

  function addNote(e: React.FormEvent) {
    e.preventDefault();
    const body = note.trim();
    if (!body) return;
    const offset = player.current?.currentTime() ?? 0;
    startTransition(async () => {
      const res = await saveNotes(meeting.id, [
        { clientRef: crypto.randomUUID(), kind: "note", offsetSeconds: offset, body },
      ]);
      if (res.ok) {
        setNote("");
        toast.success("Nota salva.");
        router.refresh();
      } else toast.error("Não foi possível salvar a nota.");
    });
  }

  function retry(jobId: string) {
    startTransition(async () => {
      const res = await retryJob(jobId);
      if (res.ok) {
        toast.success("Vamos tentar de novo.");
        router.refresh();
      } else toast.error("Não foi possível reprocessar agora.");
    });
  }

  const markers = meeting.notes.map((n) => ({
    id: n.id,
    offsetSeconds: n.offsetSeconds,
    kind: n.kind,
    label: n.kind === "bookmark" ? "Momento marcado" : (n.body ?? ""),
  }));

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] md:items-start">
      <div className="min-w-0 space-y-6">
        {meeting.audioUrl ? (
          <AudioPlayer
            key={meeting.audioKey ?? "audio"}
            ref={player}
            src={meeting.audioUrl}
            peaks={meeting.recording?.peaks}
            durationHint={meeting.recording?.durationSeconds ?? meeting.durationSeconds}
            markers={markers}
            downloadUrl={meeting.downloadUrl}
          />
        ) : (
          <Alert variant="warning">
            <p>
              O envio deste arquivo não terminou. Abra a importação e selecione o mesmo arquivo para continuar de onde
              parou.
            </p>
          </Alert>
        )}

        <section aria-labelledby="notes-title" className="bg-card shadow-soft space-y-4 rounded-2xl border p-5">
          <h2 id="notes-title" className="font-semibold">
            Notas e marcações
          </h2>
          {meeting.notes.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Nenhuma nota ainda. As notas ficam ligadas ao momento do áudio.
            </p>
          ) : (
            <ul className="space-y-2">
              {meeting.notes.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => player.current?.seek(n.offsetSeconds, true)}
                    className="bg-muted/60 hover:bg-muted flex w-full items-start gap-3 rounded-xl p-3 text-left text-sm"
                  >
                    {n.kind === "bookmark" ? (
                      <Bookmark className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
                    ) : (
                      <NotebookPen className="text-primary mt-0.5 size-4 shrink-0" aria-hidden />
                    )}
                    <span className="text-muted-foreground font-mono text-xs tabular-nums">
                      {formatClock(n.offsetSeconds)}
                    </span>
                    <span className="min-w-0 flex-1 break-words">
                      {n.kind === "bookmark" ? "Momento marcado" : n.body}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {meeting.isOwner && meeting.audioUrl ? (
            <form onSubmit={addNote} className="flex gap-2">
              <Label htmlFor="meeting-note" className="sr-only">
                Nova nota no momento atual do áudio
              </Label>
              <Input
                id="meeting-note"
                value={note}
                maxLength={2000}
                placeholder="Nota no momento atual do áudio…"
                onChange={(e) => setNote(e.target.value)}
              />
              <Button type="submit" variant="secondary" disabled={!note.trim() || pending}>
                Anotar
              </Button>
            </form>
          ) : null}
        </section>
      </div>

      <section aria-labelledby="steps-title" className="bg-card shadow-soft space-y-4 rounded-2xl border p-5">
        <h2 id="steps-title" className="font-semibold">
          Processamento
        </h2>
        <ol className="space-y-3">
          <li className="flex items-start gap-3 text-sm">
            <StepIcon
              status={meeting.recording && meeting.recording.status !== "uploading" ? "succeeded" : "running"}
            />
            <div>
              <p className="font-medium">Arquivo recebido</p>
              <p className="text-muted-foreground">
                {meeting.recording?.status === "uploading"
                  ? "Envio em andamento ou interrompido"
                  : "Guardado com segurança e criptografado"}
              </p>
            </div>
          </li>
          {meeting.jobs.map((j) => (
            <li key={j.id} className="flex items-start gap-3 text-sm">
              <StepIcon status={j.status} />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium">{JOB_LABEL[j.kind] ?? j.kind}</p>
                <p className={cn("text-muted-foreground", j.status === "failed" && "text-destructive")}>
                  {j.status === "failed" && j.lastError ? j.lastError : jobStatusText(j.kind, j.status)}
                  {j.status === "queued" && j.kind === "extract_audio" && j.attempts > 0
                    ? ` · tentativa ${j.attempts + 1} de ${j.maxAttempts}`
                    : ""}
                </p>
                {j.status === "failed" && meeting.isOwner ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => retry(j.id)} disabled={pending}>
                    <RotateCcw aria-hidden /> Tentar de novo
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
