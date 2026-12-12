"use client";

import { History, Trash2, UploadCloud } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatClock } from "@/lib/audio/recorder";
import { formatBytes, uploadErrorMessage } from "@/lib/media/formats";
import {
  deleteSession,
  isLocalStoreAvailable,
  listPendingSessions,
  type LocalSession,
} from "@/lib/recording/local-store";
import { uploadLocalSession } from "@/lib/recording/upload-session";

type ItemState = {
  status: "idle" | "uploading" | "error" | "done";
  progress: number;
  message?: string;
  meetingId?: string;
};

/**
 * Recuperação de gravações interrompidas (spec 5.2): lista o que ficou salvo
 * no aparelho e ainda não foi para a nuvem, e permite enviar ou descartar.
 */
export function PendingRecordings({
  userId,
  refreshKey = 0,
  compact = false,
}: {
  userId: string;
  refreshKey?: number;
  compact?: boolean;
}) {
  const [sessions, setSessions] = useState<LocalSession[]>([]);
  const [state, setState] = useState<Record<string, ItemState>>({});
  const [confirmDiscard, setConfirmDiscard] = useState<string | null>(null);

  useEffect(() => {
    if (!isLocalStoreAvailable()) return;
    let alive = true;
    listPendingSessions(userId)
      .then((all) => {
        // Uma gravação "em andamento" atualizada há menos de 10 s ainda está viva em outra aba.
        if (alive)
          setSessions(
            all.filter((s) => s.status !== "recording" || Date.now() - new Date(s.updatedAt).getTime() > 10_000),
          );
      })
      .catch(() => alive && setSessions([]));
    return () => {
      alive = false;
    };
  }, [userId, refreshKey]);

  async function send(s: LocalSession) {
    setState((p) => ({ ...p, [s.id]: { status: "uploading", progress: 0 } }));
    try {
      const { meetingId } = await uploadLocalSession(s, {
        onProgress: (f) => setState((p) => ({ ...p, [s.id]: { status: "uploading", progress: f } })),
      });
      setState((p) => ({ ...p, [s.id]: { status: "done", progress: 1, meetingId } }));
      toast.success("Gravação recuperada e enviada.");
    } catch (err) {
      const code = err instanceof Error ? err.message : "network";
      setState((p) => ({
        ...p,
        [s.id]: { status: "error", progress: 0, message: uploadErrorMessage(navigator.onLine ? code : "offline") },
      }));
    }
  }

  async function discard(id: string) {
    await deleteSession(id);
    setConfirmDiscard(null);
    setSessions((p) => p.filter((s) => s.id !== id));
    toast("Gravação descartada.");
  }

  if (sessions.length === 0) return null;

  if (compact) {
    return (
      <Link
        href="/recording"
        className="border-warning/40 bg-warning/10 shadow-soft hover:bg-warning/15 flex items-center gap-3 rounded-2xl border p-4 text-sm"
      >
        <History className="text-warning size-5 shrink-0" aria-hidden />
        <span>
          <strong>
            {sessions.length === 1 ? "1 gravação não foi enviada." : `${sessions.length} gravações não foram enviadas.`}
          </strong>{" "}
          Ela{sessions.length === 1 ? "" : "s"} está{sessions.length === 1 ? "" : "ão"} salva
          {sessions.length === 1 ? "" : "s"} neste aparelho. Toque para recuperar.
        </span>
      </Link>
    );
  }

  return (
    <section
      aria-labelledby="pending-title"
      className="border-warning/40 bg-warning/10 shadow-soft space-y-3 rounded-2xl border p-5"
    >
      <div className="flex items-start gap-3">
        <History className="text-warning mt-0.5 size-5 shrink-0" aria-hidden />
        <div className="space-y-1 text-sm">
          <h2 id="pending-title" className="font-medium">
            Gravações para recuperar
          </h2>
          <p className="text-muted-foreground">
            Estas gravações foram interrompidas antes de ir para a nuvem, mas estão salvas neste aparelho.
          </p>
        </div>
      </div>
      <ul className="space-y-2">
        {sessions.map((s) => {
          const st = state[s.id] ?? { status: "idle", progress: 0 };
          return (
            <li key={s.id} className="bg-card space-y-2 rounded-xl p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{s.title}</p>
                  <p className="text-muted-foreground text-[13px]">
                    {new Date(s.startedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} ·{" "}
                    {formatClock(s.elapsedSeconds)} · {formatBytes(s.bytes)}
                    {s.notes.length ? ` · ${s.notes.length} nota(s)` : ""}
                  </p>
                </div>
                {st.status === "done" && st.meetingId ? (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={`/meetings/${st.meetingId}`} prefetch>
                      Abrir conversa
                    </Link>
                  </Button>
                ) : (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => send(s)} disabled={st.status === "uploading"}>
                      <UploadCloud aria-hidden />{" "}
                      {st.status === "uploading" ? `Enviando ${Math.round(st.progress * 100)}%` : "Enviar agora"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Descartar ${s.title}`}
                      onClick={() => setConfirmDiscard(s.id)}
                      disabled={st.status === "uploading"}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                )}
              </div>
              {st.status === "error" ? <p className="text-destructive text-sm">{st.message}</p> : null}
              {confirmDiscard === s.id ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span>Apagar esta gravação do aparelho? Isso não pode ser desfeito.</span>
                  <Button size="sm" variant="destructive" onClick={() => discard(s.id)}>
                    Sim, apagar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDiscard(null)}>
                    Manter
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
