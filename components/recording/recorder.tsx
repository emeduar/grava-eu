"use client";

import { Copy, Download, Mic, Pause, Play, RotateCcw, ShieldCheck, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Waveform } from "@/components/brand/waveform";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  CONSENT_NOTICE_TEXT,
  CONSENT_NOTICE_VERSION,
  extensionFor,
  formatClock,
  micErrorMessage,
  pickMimeType,
} from "@/lib/audio/recorder";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Phase = "idle" | "starting" | "recording" | "paused" | "done";
const BAR_COUNT = 32;

export function Recorder({ organizationId, userId }: { organizationId: string | null; userId: string }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(BAR_COUNT).fill(0.08));
  const [result, setResult] = useState<{ url: string; mime: string; seconds: number } | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const elapsedRef = useRef(0);
  const tickRef = useRef<number | null>(null);

  const cleanup = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (tickRef.current) window.clearInterval(tickRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    audioCtxRef.current?.close().catch(() => {});
    rafRef.current = null;
    tickRef.current = null;
    streamRef.current = null;
    audioCtxRef.current = null;
  }, []);

  useEffect(() => () => cleanup(), [cleanup]);
  useEffect(() => () => {
    if (result) URL.revokeObjectURL(result.url);
  }, [result]);

  // Evita perder a gravação ao fechar a aba sem querer.
  useEffect(() => {
    if (phase !== "recording" && phase !== "paused") return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [phase]);

  async function registerConsent() {
    if (!organizationId) return;
    const supabase = createClient();
    const { error: dbError } = await supabase.from("recording_consents").insert({
      organization_id: organizationId,
      user_id: userId,
      notice_text: CONSENT_NOTICE_TEXT,
      notice_version: CONSENT_NOTICE_VERSION,
      user_agent: navigator.userAgent.slice(0, 300),
    });
    if (dbError) throw new Error("consent");
  }

  async function start() {
    setError(null);
    if (!consent) {
      setError("Confirme que os participantes foram avisados antes de gravar.");
      return;
    }
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Este navegador não permite gravar áudio. Use Chrome, Edge, Safari ou Firefox atualizados.");
      return;
    }
    setPhase("starting");
    try {
      await registerConsent();
    } catch {
      setPhase("idle");
      setError("Não foi possível registrar o consentimento. Verifique sua conexão e tente de novo.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      const mime = pickMimeType();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorderRef.current = rec;
      chunksRef.current = [];
      elapsedRef.current = 0;
      setElapsed(0);

      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const type = rec.mimeType || mime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        setResult({ url: URL.createObjectURL(blob), mime: type, seconds: elapsedRef.current });
        setPhase("done");
        cleanup();
      };
      rec.onstart = () => {
        setPhase("recording");
        if ("vibrate" in navigator) navigator.vibrate?.(30);
      };
      rec.onerror = () => {
        setError("A gravação foi interrompida por um erro do navegador.");
        cleanup();
        setPhase("idle");
      };

      // Medidor de nível real do microfone
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const draw = () => {
        analyser.getByteFrequencyData(data);
        const step = Math.floor(data.length / BAR_COUNT) || 1;
        const next = Array.from({ length: BAR_COUNT }, (_, i) => Math.max(0.08, (data[i * step] ?? 0) / 255));
        setLevels(next);
        rafRef.current = requestAnimationFrame(draw);
      };
      draw();

      tickRef.current = window.setInterval(() => {
        if (recorderRef.current?.state === "recording") {
          elapsedRef.current += 1;
          setElapsed(elapsedRef.current);
        }
      }, 1000);

      rec.start(1000);
    } catch (err) {
      cleanup();
      setPhase("idle");
      setError(micErrorMessage(err));
    }
  }

  function pause() {
    recorderRef.current?.pause();
    setPhase("paused");
  }
  function resume() {
    recorderRef.current?.resume();
    setPhase("recording");
  }
  function stop() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
  }
  function reset() {
    setResult(null);
    setElapsed(0);
    setLevels(Array(BAR_COUNT).fill(0.08));
    setPhase("idle");
  }

  async function copyNotice() {
    try {
      await navigator.clipboard.writeText(CONSENT_NOTICE_TEXT);
      toast.success("Aviso copiado. Cole no chat da reunião.");
    } catch {
      toast.error("Não foi possível copiar.");
    }
  }

  const active = phase === "recording" || phase === "paused";

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-profundo px-6 py-10 text-gelo shadow-soft dark:bg-petroleo/60 dark:ring-1 dark:ring-white/10">
        <div className="flex flex-col items-center gap-6 text-center">
          <div aria-live="polite" className="flex h-7 items-center gap-2 text-sm font-medium">
            {phase === "recording" ? (
              <>
                <span className="size-2.5 animate-pulse rounded-full bg-record" aria-hidden /> Gravando
              </>
            ) : phase === "paused" ? (
              "Pausado"
            ) : phase === "starting" ? (
              "Preparando o microfone…"
            ) : phase === "done" ? (
              "Gravação concluída"
            ) : (
              <span className="text-gelo/70">Pronto para gravar</span>
            )}
          </div>

          <p className="text-5xl font-light tracking-tight tabular-nums" aria-label={`Tempo: ${formatClock(elapsed)}`}>
            {formatClock(phase === "done" && result ? result.seconds : elapsed)}
          </p>

          <Waveform
            levels={active ? levels : undefined}
            animated={false}
            className={cn("h-20 w-full max-w-md text-limao", !active && "opacity-40")}
          />

          <div className="flex items-center gap-5">
            {phase === "idle" || phase === "starting" ? (
              <button
                type="button"
                onClick={start}
                disabled={phase === "starting"}
                aria-label="Iniciar gravação"
                className="grid size-20 place-items-center rounded-full bg-record text-white shadow-xl ring-8 ring-record/20 transition-transform hover:scale-105 focus-visible:ring-limao active:scale-95 disabled:opacity-60"
              >
                <Mic className="size-8" aria-hidden />
              </button>
            ) : null}
            {active ? (
              <>
                <button
                  type="button"
                  onClick={phase === "recording" ? pause : resume}
                  aria-label={phase === "recording" ? "Pausar" : "Continuar"}
                  className="grid size-14 place-items-center rounded-full bg-white/10 text-gelo ring-1 ring-white/20 hover:bg-white/15"
                >
                  {phase === "recording" ? <Pause className="size-6" aria-hidden /> : <Play className="size-6" aria-hidden />}
                </button>
                <button
                  type="button"
                  onClick={stop}
                  aria-label="Parar e finalizar"
                  className="grid size-20 place-items-center rounded-full bg-record text-white shadow-xl ring-8 ring-record/20 hover:scale-105 active:scale-95"
                >
                  <Square className="size-7 fill-current" aria-hidden />
                </button>
              </>
            ) : null}
          </div>
        </div>
      </section>

      {error ? (
        <Alert variant="error">
          <p>{error}</p>
        </Alert>
      ) : null}

      {phase === "idle" || phase === "starting" ? (
        <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-soft">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <div className="space-y-2 text-sm">
              <p className="font-medium">Avise quem vai participar</p>
              <p className="text-muted-foreground">Leia em voz alta ou cole no chat da reunião:</p>
              <blockquote className="rounded-xl bg-muted p-3 text-foreground">“{CONSENT_NOTICE_TEXT}”</blockquote>
              <Button type="button" variant="ghost" size="sm" onClick={copyNotice}>
                <Copy aria-hidden /> Copiar aviso
              </Button>
            </div>
          </div>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-primary"
            />
            <span>Informei os participantes e tenho autorização para gravar esta conversa.</span>
          </label>
        </section>
      ) : null}

      {phase === "done" && result ? (
        <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-soft">
          <p className="font-medium">Ouça sua gravação</p>
          <audio controls src={result.url} className="w-full" />
          <Alert variant="info">
            <p>
              Nesta versão a gravação fica apenas neste aparelho. O envio para a nuvem, a transcrição e o resumo chegam na próxima etapa do Grava Eu.
            </p>
          </Alert>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <a href={result.url} download={`grava-eu-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.${extensionFor(result.mime)}`}>
                <Download aria-hidden /> Baixar áudio
              </a>
            </Button>
            <Button type="button" variant="ghost" onClick={reset}>
              <RotateCcw aria-hidden /> Gravar outra
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
