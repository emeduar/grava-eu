"use client";

import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  CircleDashed,
  Clock,
  FileText,
  Lightbulb,
  ListChecks,
  Loader2,
  MessageSquareText,
  NotebookPen,
  RotateCcw,
  Settings2,
  Sparkles,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { DocsContext } from "@/components/documents/context";
import { MinutesPanel } from "@/components/documents/minutes-panel";
import { ShareButton } from "@/components/documents/share-dialog";
import { RegenerateControl, SummaryPanel } from "@/components/documents/summary-panel";
import { TasksPanel } from "@/components/documents/tasks-panel";
import { TranscriptPanel } from "@/components/documents/transcript-panel";
import { IdeasPanel, RegenerateIdeas } from "@/components/documents/ideas-panel";
import { ModePicker } from "@/components/meetings/mode-picker";
import { isStoredIdeas } from "@/lib/ai/ideas";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { MeetingDocuments } from "@/lib/data/documents";
import { toast } from "sonner";
import { AudioPlayer, type AudioPlayerHandle } from "@/components/meetings/audio-player";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { retryJob, saveNotes } from "@/lib/actions/uploads";
import { formatClock } from "@/lib/audio/recorder";
import type { MeetingDetail } from "@/lib/data/meetings";
import { isProcessingActive, JOB_LABEL, jobStatusText, type ServicesReady } from "@/lib/meeting-status";
import { cn } from "@/lib/utils";

function StepIcon({ status }: { status: string }) {
  if (status === "succeeded") return <CheckCircle2 className="text-success size-5" aria-hidden />;
  if (status === "running") return <Loader2 className="text-primary size-5 animate-spin" aria-hidden />;
  if (status === "failed") return <AlertTriangle className="text-destructive size-5" aria-hidden />;
  if (status === "awaiting_quota") return <Clock className="text-warning size-5" aria-hidden />;
  return <CircleDashed className="text-muted-foreground size-5" aria-hidden />;
}

export function MeetingWorkspace({
  meeting,
  docs: rawDocs,
  services,
  timeZone,
}: {
  meeting: MeetingDetail;
  docs: MeetingDocuments;
  services: ServicesReady;
  timeZone: string;
}) {
  const router = useRouter();
  const isIdeas = meeting.mode === "ideas";
  // Resultado de outro modo (o modo acabou de ser trocado): mostra "aguardando" até gerar de novo.
  const docs = useMemo(
    () =>
      rawDocs.summary && isStoredIdeas(rawDocs.summary.content) !== isIdeas ? { ...rawDocs, summary: null } : rawDocs,
    [rawDocs, isIdeas],
  );
  const player = useRef<AudioPlayerHandle>(null);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const [time, setTime] = useState(0);
  const [tab, setTab] = useState(
    docs.summary ? (isIdeas ? "ideias" : "resumo") : docs.transcript ? "transcricao" : "processamento",
  );
  const [focusSegment, setFocusSegment] = useState<string | null>(null);
  const active = isProcessingActive(meeting.jobs, services);
  const isTest = Boolean(docs.transcript?.isTest || docs.summary?.isTest);

  const goTo = useCallback((t: string, segmentId?: string) => {
    setTab(t);
    setFocusSegment(segmentId ?? null);
    if (segmentId) window.scrollTo({ top: 0 });
  }, []);
  const ctx = useMemo(
    () => ({
      meetingId: meeting.id,
      docs,
      canEdit: docs.permission !== "viewer",
      speakerById: new Map(docs.speakers.map((s) => [s.id, s])),
      segmentById: new Map(docs.segments.map((s) => [s.id, s])),
      player,
      goTo,
    }),
    [meeting.id, docs, goTo],
  );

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

  const waiting = (
    <div className="bg-card shadow-soft space-y-3 rounded-2xl border p-6 text-center">
      <Sparkles className="text-primary dark:text-accent mx-auto size-8" aria-hidden />
      <p className="font-semibold">
        {docs.transcript
          ? isIdeas
            ? "As ideias ainda não foram organizadas"
            : "Os documentos ainda não foram gerados"
          : "A conversa ainda não foi transcrita"}
      </p>
      <p className="text-muted-foreground mx-auto max-w-md text-sm">
        {!docs.transcript
          ? services.transcription
            ? "A transcrição está na fila e começa em instantes. Esta página se atualiza sozinha."
            : "O serviço de transcrição ainda não foi ligado (falta a chave). O áudio está salvo e será transcrito assim que for ligado."
          : services.ai
            ? isIdeas
              ? "A IA está organizando suas ideias por tema."
              : "O resumo, a ata e o plano de ação estão sendo preparados."
            : "A IA ainda não foi ligada (falta a chave da OpenAI). A transcrição já está disponível."}
      </p>
      {docs.transcript && !active ? (
        <div className="flex justify-center pt-1">{isIdeas ? <RegenerateIdeas /> : <RegenerateControl />}</div>
      ) : null}
    </div>
  );

  return (
    <DocsContext.Provider value={ctx}>
      <div className="space-y-5">
        {meeting.isOwner ? (
          <section className="bg-card shadow-soft rounded-2xl border p-4">
            <ModePicker meetingId={meeting.id} mode={meeting.mode} title="Tipo de gravação" />
          </section>
        ) : null}
        {meeting.audioUrl ? (
          <AudioPlayer
            key={meeting.audioKey ?? "audio"}
            ref={player}
            src={meeting.audioUrl}
            peaks={meeting.recording?.peaks}
            durationHint={meeting.recording?.durationSeconds ?? meeting.durationSeconds}
            markers={markers}
            downloadUrl={meeting.downloadUrl}
            onTime={setTime}
          />
        ) : meeting.source === "transcript" ? null : (
          <Alert variant="warning">
            <p>
              O envio deste arquivo não terminou. Abra a importação e selecione o mesmo arquivo para continuar de onde
              parou.
            </p>
          </Alert>
        )}

        {isTest ? (
          <Alert variant="warning">
            <AlertTriangle aria-hidden />
            <p>
              <strong>Dados de TESTE.</strong> Esta transcrição e os documentos foram gerados por um simulador, sem
              serviço real de transcrição ou IA. O texto não corresponde ao áudio.
            </p>
          </Alert>
        ) : null}

        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v);
            setFocusSegment(null);
          }}
          className="space-y-5"
        >
          <TabsList aria-label="Partes da conversa">
            {isIdeas ? (
              <TabsTrigger value="ideias">
                <Lightbulb aria-hidden /> Ideias
              </TabsTrigger>
            ) : (
              <TabsTrigger value="resumo">
                <Sparkles aria-hidden /> Resumo
              </TabsTrigger>
            )}
            <TabsTrigger value="transcricao">
              <MessageSquareText aria-hidden /> Transcrição
            </TabsTrigger>
            {isIdeas ? null : (
              <>
                <TabsTrigger value="ata">
                  <FileText aria-hidden /> Ata
                </TabsTrigger>
                <TabsTrigger value="tarefas">
                  <ListChecks aria-hidden /> Plano de ação
                  {docs.tasks.some((t) => t.status === "awaiting_confirmation") ? (
                    <span className="bg-warning size-2 rounded-full" aria-label="há tarefas para confirmar" />
                  ) : null}
                </TabsTrigger>
              </>
            )}
            <TabsTrigger value="notas">
              <NotebookPen aria-hidden /> Notas
            </TabsTrigger>
            <TabsTrigger value="processamento">
              <Settings2 aria-hidden /> Processamento
              {active ? <Loader2 className="animate-spin" aria-hidden /> : null}
            </TabsTrigger>
          </TabsList>

          {isIdeas ? (
            <TabsContent value="ideias">
              <IdeasPanel waiting={waiting} />
            </TabsContent>
          ) : (
            <TabsContent value="resumo">
              <SummaryPanel waiting={waiting} />
            </TabsContent>
          )}
          <TabsContent value="transcricao">
            {docs.transcript ? (
              <TranscriptPanel currentTime={time} timeZone={timeZone} focusSegmentId={focusSegment} />
            ) : (
              waiting
            )}
          </TabsContent>
          {isIdeas ? null : (
            <>
              <TabsContent value="ata">
                <MinutesPanel waiting={waiting} shareButton={<ShareButton timeZone={timeZone} />} />
              </TabsContent>
              <TabsContent value="tarefas">
                <TasksPanel timeZone={timeZone} waiting={waiting} />
              </TabsContent>
            </>
          )}
          <TabsContent value="notas">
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
          </TabsContent>
          <TabsContent value="processamento">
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
                        {j.status === "failed" && j.lastError ? j.lastError : jobStatusText(j.kind, j.status, services)}
                        {j.status === "queued" && j.kind === "extract_audio" && j.attempts > 0
                          ? ` · tentativa ${j.attempts + 1} de ${j.maxAttempts}`
                          : ""}
                      </p>
                      {j.status === "failed" && meeting.isOwner ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => retry(j.id)}
                          disabled={pending}
                        >
                          <RotateCcw aria-hidden /> Tentar de novo
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </TabsContent>
        </Tabs>
      </div>
    </DocsContext.Provider>
  );
}
