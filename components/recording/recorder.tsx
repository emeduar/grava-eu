"use client";

import { startLiveTranscription, type LiveSession } from "@/lib/realtime/deepgram-live";
import {
  Bookmark,
  CloudOff,
  Copy,
  ExternalLink,
  MapPin,
  Mic,
  MicOff,
  NotebookPen,
  Pause,
  Play,
  RotateCcw,
  Lock,
  ShieldCheck,
  Square,
  Trash2,
  Users,
  Lightbulb,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Waveform } from "@/components/brand/waveform";
import { PendingRecordings } from "@/components/recording/pending-recordings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CONSENT_NOTICE_TEXT,
  CONSENT_NOTICE_VERSION,
  formatClock,
  micErrorMessage,
  pickMimeType,
} from "@/lib/audio/recorder";
import { uploadErrorMessage } from "@/lib/media/formats";
import {
  appendChunk,
  createSession,
  deleteSession,
  freeSpaceBytes,
  isLocalStoreAvailable,
  LOW_SPACE_BYTES,
  requestPersistentStorage,
  updateSession,
  type LocalNote,
  type LocalSession,
} from "@/lib/recording/local-store";
import { uploadLocalSession } from "@/lib/recording/upload-session";
import { CAPTURE_MODES, type CaptureMode } from "@/lib/capture-modes";
import { ModePicker } from "@/components/meetings/mode-picker";
import { createClient } from "@/lib/supabase/client";
import type { PipelineStage } from "@/lib/upload/pipeline";
import { cn } from "@/lib/utils";

type Phase = "idle" | "starting" | "recording" | "paused" | "stopping" | "uploading" | "upload_failed" | "done";
const BAR_COUNT = 32;
/** Blocos a cada 2 s: no pior caso, perde-se só o último trecho de 2 s. */
const TIMESLICE_MS = 2000;
const SILENCE_SECONDS = 20;

const STAGE_LABEL: Record<PipelineStage, string> = {
  hashing: "Preparando o arquivo…",
  registering: "Registrando a gravação…",
  uploading: "Enviando para a nuvem…",
  confirming: "Conferindo o arquivo…",
};

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function defaultTitle(mode: CaptureMode = "meeting") {
  const d = new Date();
  return `${mode === "ideas" ? "Ideias" : "Gravação"} de ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${d
    .toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    .replace(":", "h")}`;
}

type WakeLockSentinelLike = { release: () => Promise<void> };

const CONSENT_REQUIRED_MESSAGE = "Confirme que os participantes foram avisados antes de gravar.";

export function Recorder({
  organizationId,
  userId,
  maxDurationSeconds,
  saveLocation = false,
  liveTranscription = false,
  initialMode = "meeting",
  autoStart = false,
}: {
  organizationId: string | null;
  userId: string;
  maxDurationSeconds: number;
  /** Pedir a localização ao começar (preferência do Perfil). */
  saveLocation?: boolean;
  /** Mostrar o texto ao vivo enquanto grava (só com a chave do Deepgram no servidor). */
  liveTranscription?: boolean;
  /** Modo da gravação: Reunião (pede o aviso aos participantes) ou Ideias (só você fala). */
  initialMode?: CaptureMode;
  /** Gravar com um toque: começa assim que a tela abre (só em modos sem outras pessoas). */
  autoStart?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setMode] = useState<CaptureMode>(initialMode);
  const needsConsent = CAPTURE_MODES[mode].needsConsent;
  const [consentChecked, setConsent] = useState(false);
  // Modo Ideias: só a própria pessoa fala, então não há participantes para avisar.
  const consent = consentChecked || !needsConsent;
  const consentRef = useRef<HTMLInputElement>(null);
  const [playbackFailed, setPlaybackFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(BAR_COUNT).fill(0.08));
  const [title, setTitle] = useState("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string>("");
  const [notes, setNotes] = useState<LocalNote[]>([]);
  const [noteDraft, setNoteDraft] = useState("");
  const [tab, setTab] = useState<"notes" | "bookmarks">("notes");
  const [silent, setSilent] = useState(false);
  const [stage, setStage] = useState<PipelineStage | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; meetingId: string } | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [pendingRefresh, setPendingRefresh] = useState(0);
  const [place, setPlace] = useState<"off" | "asking" | "saved" | "denied">("off");

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const tickRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const seqRef = useRef(0);
  const sessionRef = useRef<LocalSession | null>(null);
  const writeChain = useRef<Promise<void>>(Promise.resolve());
  const silenceSinceRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const cancelledRef = useRef(false);
  const liveRef = useRef<LiveSession | null>(null);
  const [liveOn, setLiveOn] = useState(liveTranscription);
  // Modo "música e som ambiente": grava o som como ele é, sem nenhum ajuste automático do navegador.
  const [musicMode, setMusicMode] = useState(false);
  const [live, setLive] = useState<{ status: "off" | "connecting" | "live" | "error" | "closed"; text: string }>({
    status: "off",
    text: "",
  });

  const cleanupMedia = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (tickRef.current) window.clearInterval(tickRef.current);
    liveRef.current?.stop();
    liveRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    audioCtxRef.current?.close().catch(() => {});
    wakeLockRef.current?.release().catch(() => {});
    rafRef.current = null;
    tickRef.current = null;
    streamRef.current = null;
    audioCtxRef.current = null;
    wakeLockRef.current = null;
  }, []);

  useEffect(() => () => cleanupMedia(), [cleanupMedia]);
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );

  // Lista de microfones (os nomes só aparecem depois da permissão)
  const loadDevices = useCallback(() => {
    const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    if (!md?.enumerateDevices) return;
    md.enumerateDevices()
      .then((all) => setDevices(all.filter((d) => d.kind === "audioinput" && d.deviceId)))
      .catch(() => setDevices([]));
  }, []);
  useEffect(() => {
    navigator.mediaDevices
      ?.enumerateDevices?.()
      .then((all) => setDevices(all.filter((d) => d.kind === "audioinput" && d.deviceId)))
      .catch(() => setDevices([]));
    navigator.mediaDevices?.addEventListener?.("devicechange", loadDevices);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", loadDevices);
  }, [loadDevices]);

  // Aviso de pouco espaço no aparelho (spec 30.4)
  useEffect(() => {
    freeSpaceBytes().then((free) => {
      if (free !== null && free < LOW_SPACE_BYTES)
        setWarning("Pouco espaço livre neste aparelho (menos de 500 MB). Libere espaço para gravações longas.");
    });
  }, []);

  // Não deixa fechar a aba sem querer durante a gravação ou o envio
  useEffect(() => {
    if (!["recording", "paused", "stopping", "uploading"].includes(phase)) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [phase]);

  // Mantém a tela ligada durante a gravação (importante no iPhone — spec 5.4)
  useEffect(() => {
    if (phase !== "recording" && phase !== "paused") return;
    const reacquire = async () => {
      if (document.visibilityState !== "visible" || wakeLockRef.current) return;
      try {
        const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLockSentinelLike> } })
          .wakeLock;
        if (wl) wakeLockRef.current = await wl.request("screen");
      } catch {
        // sem suporte: segue normalmente
      }
    };
    reacquire();
    const onVis = () => {
      if (document.visibilityState === "visible") {
        wakeLockRef.current = null;
        reacquire();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [phase]);

  const persistNotes = useCallback((next: LocalNote[]) => {
    setNotes(next);
    const s = sessionRef.current;
    if (s) updateSession(s.id, { notes: next }).catch(() => {});
  }, []);

  async function registerConsent() {
    if (!organizationId || !needsConsent) return;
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

  const upload = useCallback(async (session: LocalSession) => {
    setPhase("uploading");
    setUploadError(null);
    setProgress(0);
    try {
      const { meetingId, blob } = await uploadLocalSession(session, { onStage: setStage, onProgress: setProgress });
      setPlaybackFailed(false);
      setResult({ url: URL.createObjectURL(blob), meetingId });
      setPhase("done");
      toast.success("Gravação salva na nuvem.");
    } catch (err) {
      const code = err instanceof Error ? err.message : "network";
      setUploadError(uploadErrorMessage(navigator.onLine ? code : "offline"));
      setPhase("upload_failed");
    } finally {
      setStage(null);
    }
  }, []);

  // Sem internet: tenta de novo sozinho quando a conexão voltar
  useEffect(() => {
    if (phase !== "upload_failed") return;
    const onOnline = () => {
      if (sessionRef.current) upload(sessionRef.current);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [phase, upload]);

  // Gravar com um toque: começa sozinho uma única vez, se o modo não pede o aviso aos participantes.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current || needsConsent) return;
    autoStarted.current = true;
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, needsConsent]);

  async function start() {
    setError(null);
    setUploadError(null);
    if (!consent) {
      setError(CONSENT_REQUIRED_MESSAGE);
      consentRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      consentRef.current?.focus({ preventScroll: true });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Este navegador não permite gravar áudio. Use Chrome, Edge, Safari ou Firefox atualizados.");
      return;
    }
    if (!isLocalStoreAvailable()) {
      setError(
        "Este navegador não permite salvar a gravação no aparelho (modo anônimo?). Abra o Grava Eu numa janela normal.",
      );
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
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          // Gravação de reunião: sem "limpeza" agressiva do navegador, que deixa a voz abafada e cortada.
          // No modo música, também sem ajuste automático de volume e em estéreo.
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: !musicMode,
          channelCount: { ideal: musicMode ? 2 : 1 },
          sampleRate: { ideal: 48000 },
        },
      });
      streamRef.current = stream;
      loadDevices();
      requestPersistentStorage();

      // Volume: o som passa por um reforço + compressor (nivela voz baixa e evita estourar),
      // e é esse som tratado que é gravado. Alta definição: 48 kHz e taxa alta.
      const ctx = new AudioContext({ sampleRate: 48000 });
      audioCtxRef.current = ctx;
      void ctx.resume();
      const boost = ctx.createGain();
      boost.gain.value = musicMode ? 1.5 : 3;
      const leveler = ctx.createDynamicsCompressor();
      leveler.threshold.value = musicMode ? -12 : -26;
      leveler.knee.value = 10;
      leveler.ratio.value = musicMode ? 2 : 4;
      leveler.attack.value = 0.003;
      leveler.release.value = 0.25;
      const out = ctx.createMediaStreamDestination();
      ctx.createMediaStreamSource(stream).connect(boost);
      boost.connect(leveler);
      leveler.connect(out);
      const recStream = out.stream;

      const mime = pickMimeType();
      const rec = new MediaRecorder(recStream, {
        ...(mime ? { mimeType: mime } : {}),
        audioBitsPerSecond: musicMode ? 256000 : 192000,
      });
      recorderRef.current = rec;
      cancelledRef.current = false;
      seqRef.current = 0;
      elapsedRef.current = 0;
      setElapsed(0);
      setNotes([]);

      const track = stream.getAudioTracks()[0];
      const session = await createSession({
        id: newId(),
        userId,
        title: title.trim() || defaultTitle(mode),
        mimeType: rec.mimeType || mime || "audio/webm",
        mode,
        startedAt: new Date().toISOString(),
        deviceLabel: track?.label?.slice(0, 200) || undefined,
      });
      sessionRef.current = session;
      if (!title.trim()) setTitle(session.title);
      captureLocation(session.id);

      // Cada bloco vai direto para o IndexedDB, em ordem
      rec.ondataavailable = (e) => {
        if (e.data.size === 0 || cancelledRef.current) return;
        const seq = seqRef.current++;
        const secs = elapsedRef.current;
        writeChain.current = writeChain.current
          .then(() => appendChunk(session.id, seq, e.data, secs))
          .catch(() => setWarning("Não foi possível salvar um trecho no aparelho. Verifique o espaço livre."));
      };
      rec.onstop = async () => {
        cleanupMedia();
        await writeChain.current;
        if (cancelledRef.current) return;
        const saved = await updateSession(session.id, { status: "stopped", elapsedSeconds: elapsedRef.current });
        if (saved) {
          sessionRef.current = saved;
          upload(saved);
        }
      };
      rec.onstart = () => {
        setPhase("recording");
        navigator.vibrate?.(30);
      };
      rec.onerror = () => {
        setWarning("O navegador interrompeu a gravação. O que foi gravado até aqui está salvo.");
        if (rec.state !== "inactive") rec.stop();
      };
      track?.addEventListener("ended", () => {
        setWarning("O microfone foi desconectado. Salvamos o que foi gravado até aqui.");
        if (rec.state !== "inactive") rec.stop();
      });

      // Medidor de nível real + detecção de silêncio
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      leveler.connect(analyser);
      const freq = new Uint8Array(analyser.frequencyBinCount);
      const wave = new Uint8Array(analyser.fftSize);
      const draw = () => {
        analyser.getByteFrequencyData(freq);
        analyser.getByteTimeDomainData(wave);
        const step = Math.floor(freq.length / BAR_COUNT) || 1;
        setLevels(Array.from({ length: BAR_COUNT }, (_, i) => Math.max(0.08, (freq[i * step] ?? 0) / 255)));
        let peak = 0;
        for (const v of wave) peak = Math.max(peak, Math.abs(v - 128));
        const now = performance.now();
        if (recorderRef.current?.state === "recording" && peak < 3) {
          silenceSinceRef.current ??= now;
          if (now - silenceSinceRef.current > SILENCE_SECONDS * 1000) setSilent(true);
        } else {
          silenceSinceRef.current = null;
          setSilent(false);
        }
        rafRef.current = requestAnimationFrame(draw);
      };
      draw();

      tickRef.current = window.setInterval(() => {
        if (recorderRef.current?.state === "recording") {
          elapsedRef.current += 1;
          setElapsed(elapsedRef.current);
          if (elapsedRef.current >= maxDurationSeconds) {
            toast.info("Chegamos ao limite de duração do seu plano. A gravação foi finalizada e salva.");
            recorderRef.current.stop();
          }
        }
      }, 1000);

      rec.start(TIMESLICE_MS);
      if (liveTranscription && liveOn) startLive(recStream, stream);
    } catch (err) {
      cleanupMedia();
      setPhase("idle");
      setError(micErrorMessage(err));
    }
  }

  /** Texto ao vivo: se falhar, a gravação segue normal (a transcrição completa vem depois). */
  function startLive(stream: MediaStream, mic: MediaStream) {
    setLive({ status: "connecting", text: "" });
    startLiveTranscription({
      stream,
      getToken: async () => {
        const res = await fetch("/api/realtime/token", { method: "POST" });
        if (!res.ok) throw new Error("token");
        return ((await res.json()) as { token: string }).token;
      },
      onText: (text) => setLive((l) => ({ ...l, text })),
      onStatus: (status) => setLive((l) => ({ ...l, status })),
    })
      .then((s) => {
        if (streamRef.current === mic) liveRef.current = s;
        else s.stop();
      })
      .catch(() => setLive((l) => ({ ...l, status: "error" })));
  }

  /** Pede a posição ao navegador (só com a preferência ligada) e guarda junto da gravação. */
  function captureLocation(sessionId: string) {
    if (!saveLocation || !("geolocation" in navigator)) {
      setPlace("off");
      return;
    }
    setPlace("asking");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const location = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
          capturedAt: new Date(pos.timestamp || Date.now()).toISOString(),
        };
        updateSession(sessionId, { location })
          .then((saved) => {
            if (saved && sessionRef.current?.id === sessionId) sessionRef.current = saved;
          })
          .catch(() => {});
        setPlace("saved");
      },
      () => setPlace("denied"),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 },
    );
  }

  function pause() {
    recorderRef.current?.pause();
    liveRef.current?.pause();
    setPhase("paused");
  }
  function resume() {
    recorderRef.current?.resume();
    liveRef.current?.resume();
    setPhase("recording");
  }
  function stop() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      setPhase("stopping");
      recorderRef.current.stop();
    }
  }
  async function cancel() {
    cancelledRef.current = true;
    setConfirmCancel(false);
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
    cleanupMedia();
    await writeChain.current;
    const s = sessionRef.current;
    if (s) {
      await deleteSession(s.id);
    }
    sessionRef.current = null;
    reset();
    toast("Gravação descartada.");
  }
  function reset() {
    setResult(null);
    setElapsed(0);
    setNotes([]);
    setTitle("");
    setUploadError(null);
    setLevels(Array(BAR_COUNT).fill(0.08));
    setLive({ status: "off", text: "" });
    setPhase("idle");
    setPendingRefresh((n) => n + 1);
  }

  function addBookmark() {
    persistNotes([...notes, { id: newId(), kind: "bookmark", offsetSeconds: elapsedRef.current }]);
    toast.success(`Momento marcado em ${formatClock(elapsedRef.current)}`);
  }
  function addNote() {
    const body = noteDraft.trim();
    if (!body) return;
    persistNotes([
      ...notes,
      { id: newId(), kind: "note", offsetSeconds: elapsedRef.current, body: body.slice(0, 2000) },
    ]);
    setNoteDraft("");
  }
  function changeTitle(value: string) {
    setTitle(value);
    const s = sessionRef.current;
    if (s && value.trim()) updateSession(s.id, { title: value.trim().slice(0, 200) }).catch(() => {});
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
  const visibleNotes = notes.filter((n) => (tab === "notes" ? n.kind === "note" : n.kind === "bookmark"));

  return (
    <div className="space-y-6">
      {phase === "idle" ? <PendingRecordings userId={userId} refreshKey={pendingRefresh} /> : null}

      {phase === "idle" ? (
        <div role="radiogroup" aria-label="O que você vai gravar?" className="grid grid-cols-2 gap-2 sm:max-w-md">
          {(["ideas", "meeting"] as const).map((m) => {
            const Icon = m === "ideas" ? Lightbulb : Users;
            const selected = mode === m;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setMode(m)}
                className={cn(
                  "bg-card focus-visible:ring-ring flex items-center gap-2 rounded-xl border p-3 text-left text-sm font-medium focus-visible:ring-2 focus-visible:outline-none",
                  selected ? "border-primary bg-secondary ring-primary ring-1" : "hover:bg-muted",
                )}
              >
                <Icon
                  className={cn("size-5 shrink-0", selected ? "text-primary" : "text-muted-foreground")}
                  aria-hidden
                />
                <span>
                  {CAPTURE_MODES[m].label}
                  <span className="text-muted-foreground block text-xs font-normal">{CAPTURE_MODES[m].short}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {phase === "idle" || phase === "starting" || active ? (
        <div className="space-y-1.5">
          <Label htmlFor="rec-title">Título da conversa</Label>
          <Input
            id="rec-title"
            value={title}
            maxLength={200}
            placeholder="Ex.: Reunião comercial com a Acme"
            onChange={(e) => changeTitle(e.target.value)}
          />
        </div>
      ) : null}

      <section className="bg-profundo text-gelo shadow-soft dark:bg-petroleo/60 relative overflow-hidden rounded-3xl px-6 py-10 dark:ring-1 dark:ring-white/10">
        <div className="flex flex-col items-center gap-6 text-center">
          <div aria-live="polite" className="flex min-h-7 items-center gap-2 text-sm font-medium">
            {phase === "recording" ? (
              <>
                <span className="bg-record size-2.5 animate-pulse rounded-full" aria-hidden /> Gravando ·{" "}
                {silent ? <span className="text-warning">não estamos ouvindo nada</span> : "microfone OK"}
              </>
            ) : phase === "paused" ? (
              "Pausado"
            ) : phase === "starting" ? (
              "Preparando o microfone…"
            ) : phase === "stopping" ? (
              "Salvando…"
            ) : phase === "uploading" ? (
              ((stage && STAGE_LABEL[stage]) ?? "Enviando…")
            ) : phase === "upload_failed" ? (
              "Salvo neste aparelho"
            ) : phase === "done" ? (
              "Gravação salva na nuvem"
            ) : (
              <span className="text-gelo/70">Pronto para gravar</span>
            )}
          </div>

          <p className="text-5xl font-light tracking-tight tabular-nums" aria-label={`Tempo: ${formatClock(elapsed)}`}>
            {formatClock(elapsed)}
          </p>

          <Waveform
            levels={active ? levels : undefined}
            animated={false}
            className={cn("text-limao h-20 w-full max-w-md", !active && "opacity-40")}
          />

          {phase === "uploading" ? (
            <div className="w-full max-w-sm space-y-2">
              <div
                role="progressbar"
                aria-label="Progresso do envio"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress * 100)}
                className="h-2 w-full overflow-hidden rounded-full bg-white/15"
              >
                <div
                  className="bg-limao h-full rounded-full transition-[width]"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
              <p className="text-gelo/70 text-xs">{Math.round(progress * 100)}% · não feche esta tela</p>
            </div>
          ) : null}

          <div className="flex items-center gap-5">
            {phase === "idle" || phase === "starting" ? (
              <button
                type="button"
                onClick={start}
                disabled={phase === "starting"}
                aria-label="Iniciar gravação"
                aria-describedby={consent ? undefined : "rec-consent-hint"}
                className={cn(
                  "bg-record ring-record/20 focus-visible:ring-limao relative grid size-20 place-items-center rounded-full text-white shadow-xl ring-8 transition-transform hover:scale-105 active:scale-95 disabled:opacity-60",
                  !consent && "opacity-60 hover:scale-100",
                )}
              >
                <Mic className="size-8" aria-hidden />
                {!consent ? (
                  <span className="bg-gelo text-profundo absolute -right-1 -bottom-1 grid size-7 place-items-center rounded-full shadow">
                    <Lock className="size-4" aria-hidden />
                  </span>
                ) : null}
              </button>
            ) : null}
            {active ? (
              <>
                <button
                  type="button"
                  onClick={addBookmark}
                  aria-label="Marcar momento importante"
                  className="text-gelo grid size-14 place-items-center rounded-full bg-white/10 ring-1 ring-white/20 hover:bg-white/15"
                >
                  <Bookmark className="size-6" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={phase === "recording" ? pause : resume}
                  aria-label={phase === "recording" ? "Pausar" : "Continuar"}
                  className="text-gelo grid size-14 place-items-center rounded-full bg-white/10 ring-1 ring-white/20 hover:bg-white/15"
                >
                  {phase === "recording" ? (
                    <Pause className="size-6" aria-hidden />
                  ) : (
                    <Play className="size-6" aria-hidden />
                  )}
                </button>
                <button
                  type="button"
                  onClick={stop}
                  aria-label="Parar e salvar"
                  className="bg-record ring-record/20 grid size-20 place-items-center rounded-full text-white shadow-xl ring-8 hover:scale-105 active:scale-95"
                >
                  <Square className="size-7 fill-current" aria-hidden />
                </button>
              </>
            ) : null}
          </div>
          {active ? (
            <p className="text-gelo/60 text-xs">Cada trecho é salvo neste aparelho a cada 2 segundos.</p>
          ) : null}
          {(phase === "idle" || phase === "starting") && !consent ? (
            <p id="rec-consent-hint" className="text-gelo flex max-w-sm items-center gap-2 text-sm">
              <Lock className="text-limao size-4 shrink-0" aria-hidden />
              Para liberar a gravação, avise os participantes e marque a confirmação logo abaixo.
            </p>
          ) : null}
        </div>
      </section>

      {error ? (
        <Alert variant="error">
          <p>{error}</p>
        </Alert>
      ) : null}
      {warning ? (
        <Alert variant="warning">
          <p>{warning}</p>
        </Alert>
      ) : null}
      {active && live.status !== "off" ? (
        <section aria-label="Transcrição ao vivo" className="bg-card space-y-2 rounded-2xl border p-4">
          <p className="text-muted-foreground flex items-center gap-2 text-[13px] font-medium">
            <span
              className={cn(
                "size-2 rounded-full",
                live.status === "live"
                  ? "bg-record animate-pulse"
                  : live.status === "error"
                    ? "bg-amber-500"
                    : "bg-muted-foreground",
              )}
              aria-hidden
            />
            {live.status === "connecting"
              ? "Ligando o texto ao vivo…"
              : live.status === "live"
                ? "Texto ao vivo (prévia; a transcrição completa sai depois)"
                : live.status === "error"
                  ? "O texto ao vivo parou. A gravação continua normalmente."
                  : "Texto ao vivo encerrado."}
          </p>
          <p className="max-h-48 overflow-y-auto text-[15px] leading-relaxed" aria-live="polite">
            {live.text || <span className="text-muted-foreground">Comece a falar…</span>}
          </p>
        </section>
      ) : null}
      {active && place !== "off" ? (
        <p className="text-muted-foreground flex items-center justify-center gap-1.5 text-[13px]" aria-live="polite">
          <MapPin className="size-3.5" aria-hidden />
          {place === "asking"
            ? "Pegando a localização…"
            : place === "saved"
              ? "Localização registrada."
              : "Sem localização (permissão negada). A gravação continua normalmente."}
        </p>
      ) : null}
      {silent && phase === "recording" ? (
        <Alert variant="warning">
          <MicOff aria-hidden />
          <p>Faz {SILENCE_SECONDS} segundos que não ouvimos nada. Confira se o microfone está ligado e sem mudo.</p>
        </Alert>
      ) : null}

      {phase === "idle" || phase === "starting" ? (
        <section className="bg-card shadow-soft space-y-4 rounded-2xl border p-5">
          {devices.length > 1 ? (
            <div className="space-y-1.5">
              <Label htmlFor="rec-device">Microfone</Label>
              <select
                id="rec-device"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                className="border-input bg-card h-11 w-full rounded-xl border px-3 text-sm"
              >
                <option value="">Padrão do sistema</option>
                {devices.map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Microfone ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {needsConsent ? (
            <div
              role="group"
              aria-labelledby="rec-consent-title"
              className={cn(
                "space-y-3 rounded-2xl border-2 p-4 transition-colors",
                consent ? "border-success/60 bg-success/5" : "border-primary bg-secondary",
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 id="rec-consent-title" className="flex items-center gap-2 text-base font-semibold">
                  <ShieldCheck
                    className={cn("size-6 shrink-0", consent ? "text-success" : "text-primary")}
                    aria-hidden
                  />
                  Avise quem vai participar
                </h2>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                    consent ? "bg-success dark:text-profundo text-white" : "bg-accent text-accent-foreground",
                  )}
                >
                  {consent ? "Confirmado" : "Obrigatório"}
                </span>
              </div>
              <p className="text-sm">
                Antes de gravar, leia este aviso em voz alta ou cole no chat da reunião. É a lei: as pessoas precisam
                saber que estão sendo gravadas.
              </p>
              <blockquote className="bg-card text-foreground rounded-xl border p-3 text-sm">
                “{CONSENT_NOTICE_TEXT}”
              </blockquote>
              <Button type="button" variant="outline" size="sm" onClick={copyNotice}>
                <Copy aria-hidden /> Copiar aviso
              </Button>
              <label
                className={cn(
                  "bg-card flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 text-sm font-medium",
                  consent ? "border-success" : "border-primary",
                )}
              >
                <input
                  ref={consentRef}
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => {
                    setConsent(e.target.checked);
                    if (e.target.checked) setError((err) => (err === CONSENT_REQUIRED_MESSAGE ? null : err));
                  }}
                  aria-required="true"
                  className="accent-primary mt-0.5 size-5 shrink-0"
                />
                <span>Informei os participantes e tenho autorização para gravar esta conversa.</span>
              </label>
            </div>
          ) : (
            <p className="bg-secondary flex items-start gap-2 rounded-2xl p-4 text-sm">
              <Lightbulb className="text-primary mt-0.5 size-5 shrink-0" aria-hidden />
              <span>
                Modo Ideias: fale à vontade, só você. No fim, a IA organiza suas ideias por tema. Vai gravar outras
                pessoas? Escolha <strong>Reunião</strong> acima.
              </span>
            </p>
          )}
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={musicMode}
              onChange={(e) => setMusicMode(e.target.checked)}
              className="accent-primary mt-0.5 size-4 shrink-0"
            />
            <span>
              Gravar música e som ambiente (som original, sem ajustes automáticos, em estéreo e com mais qualidade).
            </span>
          </label>
          {liveTranscription ? (
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={liveOn}
                onChange={(e) => setLiveOn(e.target.checked)}
                className="accent-primary mt-0.5 size-4 shrink-0"
              />
              <span>Mostrar o texto ao vivo enquanto gravo (prévia; a transcrição completa sai depois).</span>
            </label>
          ) : null}
          <p className="text-muted-foreground text-xs">
            No iPhone, mantenha o Grava Eu aberto e a tela ligada durante a gravação. Se algo interromper, o que já foi
            gravado fica salvo.
          </p>
        </section>
      ) : null}

      {active ? (
        <section className="bg-card shadow-soft space-y-4 rounded-2xl border p-5">
          <div role="tablist" aria-label="Notas e marcações" className="flex gap-2">
            {(["notes", "bookmarks"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                type="button"
                id={`rec-tab-${t}`}
                aria-controls="rec-tabpanel"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-sm font-medium",
                  tab === t
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                {t === "notes" ? "Notas" : "Marcações"} (
                {notes.filter((n) => (t === "notes" ? n.kind === "note" : n.kind === "bookmark")).length})
              </button>
            ))}
          </div>
          <div id="rec-tabpanel" role="tabpanel" aria-labelledby={`rec-tab-${tab}`} className="space-y-4">
            {tab === "notes" ? (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  addNote();
                }}
              >
                <Label htmlFor="rec-note" className="sr-only">
                  Nova nota
                </Label>
                <Input
                  id="rec-note"
                  value={noteDraft}
                  maxLength={2000}
                  placeholder="Escreva uma nota…"
                  onChange={(e) => setNoteDraft(e.target.value)}
                />
                <Button type="submit" variant="secondary" disabled={!noteDraft.trim()}>
                  <NotebookPen aria-hidden /> Anotar
                </Button>
              </form>
            ) : null}
            {visibleNotes.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {tab === "notes"
                  ? "As notas ficam ligadas ao momento da gravação."
                  : "Toque no marcador para guardar um momento importante."}
              </p>
            ) : (
              <ul className="space-y-2">
                {visibleNotes.map((n) => (
                  <li key={n.id} className="bg-muted/60 flex items-start gap-3 rounded-xl p-3 text-sm">
                    <span className="text-muted-foreground font-mono text-xs tabular-nums">
                      {formatClock(n.offsetSeconds)}
                    </span>
                    <span className="min-w-0 flex-1 break-words">
                      {n.kind === "bookmark" ? "Momento marcado" : n.body}
                    </span>
                    <button
                      type="button"
                      aria-label="Remover"
                      onClick={() => persistNotes(notes.filter((x) => x.id !== n.id))}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="border-t pt-3">
            {confirmCancel ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>Descartar esta gravação? Isso não pode ser desfeito.</span>
                <Button type="button" size="sm" variant="destructive" onClick={cancel}>
                  Sim, descartar
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmCancel(false)}>
                  Continuar gravando
                </Button>
              </div>
            ) : (
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmCancel(true)}>
                <Trash2 aria-hidden /> Cancelar gravação
              </Button>
            )}
          </div>
        </section>
      ) : null}

      {phase === "upload_failed" ? (
        <section className="bg-card shadow-soft space-y-3 rounded-2xl border p-5">
          <div className="flex items-start gap-3">
            <CloudOff className="text-warning mt-0.5 size-5 shrink-0" aria-hidden />
            <div className="space-y-1 text-sm">
              <p className="font-medium">Sua gravação está salva neste aparelho</p>
              <p className="text-muted-foreground">
                {uploadError} Assim que a internet voltar, enviamos automaticamente.
              </p>
            </div>
          </div>
          <Button type="button" onClick={() => sessionRef.current && upload(sessionRef.current)}>
            <RotateCcw aria-hidden /> Tentar enviar agora
          </Button>
        </section>
      ) : null}

      {phase === "done" && result ? (
        <section className="bg-card shadow-soft space-y-4 rounded-2xl border p-5">
          <p className="font-medium">Ouça sua gravação</p>
          {playbackFailed ? (
            <p className="bg-muted rounded-xl p-3 text-sm">
              Este navegador não conseguiu tocar a prévia, mas a gravação foi salva normalmente. Você pode ouvir na
              conversa.
            </p>
          ) : (
            <audio controls src={result.url} onError={() => setPlaybackFailed(true)} className="w-full" />
          )}
          <p className="text-muted-foreground text-sm">
            A gravação foi salva com segurança. Agora o Grava Eu prepara o áudio e gera a transcrição e{" "}
            {mode === "ideas" ? "a lista de ideias" : "o resumo e o plano de ação"}. Acompanhe tudo em Abrir conversa.
          </p>
          <ModePicker meetingId={result.meetingId} mode={mode} onChanged={setMode} />
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href={`/meetings/${result.meetingId}`} prefetch>
                <ExternalLink aria-hidden /> Abrir conversa
              </Link>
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
