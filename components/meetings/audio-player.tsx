"use client";

import { Bookmark, Download, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatClock } from "@/lib/audio/recorder";
import { cn } from "@/lib/utils";

const BAR_COUNT = 64;

function resample(values: number[], count: number): number[] {
  if (values.length <= count) return values;
  const per = values.length / count;
  return Array.from({ length: count }, (_, i) => {
    let m = 0;
    for (let k = Math.floor(i * per); k < Math.floor((i + 1) * per); k++) m = Math.max(m, values[k] ?? 0);
    return m;
  });
}

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3] as const;

export type PlayerMarker = { id: string; offsetSeconds: number; label: string; kind: "note" | "bookmark" };
export type AudioPlayerHandle = {
  seek: (seconds: number, play?: boolean) => void;
  currentTime: () => number;
  /** Toca só um trecho (ex.: "Ouvir trecho da voz" — spec 9) e pausa no fim. */
  playRange: (start: number, end: number) => void;
  pause: () => void;
};

/**
 * Player (spec 15): play/pausa, ±10 s, volume, velocidade, forma de onda,
 * linha do tempo com marcadores e download autorizado (link temporário).
 * Transcrição sincronizada e navegação por participante chegam na etapa 3.
 */
export const AudioPlayer = forwardRef<
  AudioPlayerHandle,
  {
    src: string;
    peaks?: number[] | null;
    durationHint?: number | null;
    markers?: PlayerMarker[];
    downloadUrl?: string | null;
    /** Avisa o tempo atual (sincronizar a transcrição — spec 7). */
    onTime?: (seconds: number) => void;
  }
>(function AudioPlayer({ src, peaks, durationHint, markers = [], downloadUrl, onTime }, ref) {
  const audioRef = useRef<HTMLAudioElement>(null);
  // O link temporário muda a cada atualização da página; o player fica com o primeiro
  // para não reiniciar o áudio (o componente é recriado quando o arquivo muda de fato).
  const [stableSrc] = useState(src);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(durationHint ?? 0);
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState(false);

  const seek = useCallback((seconds: number, play = false) => {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = Math.max(0, Math.min(seconds, a.duration || seconds));
    setTime(a.currentTime);
    if (play) a.play().catch(() => {});
  }, []);

  const stopAt = useRef<number | null>(null);
  const playRange = useCallback(
    (start: number, end: number) => {
      stopAt.current = end;
      seek(start, true);
    },
    [seek],
  );
  useImperativeHandle(
    ref,
    () => ({
      seek: (s: number, p?: boolean) => {
        stopAt.current = null;
        seek(s, p);
      },
      currentTime: () => audioRef.current?.currentTime ?? 0,
      playRange,
      pause: () => audioRef.current?.pause(),
    }),
    [seek, playRange],
  );

  useEffect(() => {
    const a = audioRef.current;
    if (a) a.playbackRate = speed;
  }, [speed]);
  useEffect(() => {
    const a = audioRef.current;
    if (a) {
      a.volume = volume;
      a.muted = muted;
    }
  }, [volume, muted]);

  function toggle() {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) a.play().catch(() => setError(true));
    else a.pause();
  }

  const total = duration > 0 && Number.isFinite(duration) ? duration : (durationHint ?? 0);
  const pct = total > 0 ? Math.min(100, (time / total) * 100) : 0;
  const bars = peaks && peaks.length > 0 ? resample(peaks, BAR_COUNT) : null;

  return (
    <section aria-label="Player de áudio" className="bg-card shadow-soft space-y-4 rounded-2xl border p-5">
      <audio
        ref={audioRef}
        src={stableSrc}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          setTime(a.currentTime);
          onTime?.(a.currentTime);
          if (stopAt.current !== null && a.currentTime >= stopAt.current) {
            stopAt.current = null;
            a.pause();
          }
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onError={() => setError(true)}
      />

      {/* Forma de onda + linha do tempo */}
      <div className="relative">
        <div aria-hidden className="flex h-16 items-center gap-[2px]">
          {(bars ?? Array.from({ length: BAR_COUNT }, () => 0.15)).map((p, i, arr) => {
            const played = (i / arr.length) * 100 < pct;
            return (
              <span
                key={i}
                className={cn("min-w-0 flex-1 rounded-full", played ? "bg-primary" : "bg-muted-foreground/25")}
                style={{ height: `${Math.max(6, p * 100)}%` }}
              />
            );
          })}
        </div>
        {markers.map((m) =>
          total > 0 ? (
            <button
              key={m.id}
              type="button"
              title={`${formatClock(m.offsetSeconds)} · ${m.label}`}
              aria-label={`Ir para ${formatClock(m.offsetSeconds)}: ${m.label}`}
              onClick={() => seek(m.offsetSeconds, true)}
              className="absolute -top-2 -ml-1.5 grid size-3 place-items-center"
              style={{ left: `${Math.min(100, (m.offsetSeconds / total) * 100)}%` }}
            >
              <span
                className={cn(
                  "ring-card size-2.5 rounded-full ring-2",
                  m.kind === "bookmark" ? "bg-warning" : "bg-accent-foreground",
                )}
              />
            </button>
          ) : null,
        )}
        <input
          type="range"
          min={0}
          max={total || 0}
          step={0.1}
          value={Math.min(time, total || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Linha do tempo"
          aria-valuetext={`${formatClock(time)} de ${formatClock(total)}`}
          className="absolute inset-0 h-16 w-full cursor-pointer opacity-0"
        />
      </div>

      <div className="text-muted-foreground flex items-center justify-between text-sm tabular-nums">
        <span>{formatClock(time)}</span>
        <span>{formatClock(total)}</span>
      </div>

      <div className="flex flex-col items-center gap-3 lg:flex-row lg:justify-between">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Voltar 10 segundos"
            onClick={() => seek(time - 10)}
          >
            <RotateCcw aria-hidden />
          </Button>
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? "Pausar" : "Tocar"}
            className="bg-primary text-primary-foreground shadow-soft grid size-14 place-items-center rounded-full transition-transform hover:scale-105 active:scale-95"
          >
            {playing ? <Pause className="size-6" aria-hidden /> : <Play className="ml-0.5 size-6" aria-hidden />}
          </button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Avançar 10 segundos"
            onClick={() => seek(time + 10)}
          >
            <RotateCw aria-hidden />
          </Button>
        </div>

        <div className="flex w-full flex-wrap items-center justify-between gap-2 lg:w-auto lg:justify-end">
          <label className="sr-only" htmlFor="player-speed">
            Velocidade
          </label>
          <select
            id="player-speed"
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="border-input bg-card h-9 rounded-xl border px-2 text-sm"
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s.toLocaleString("pt-BR")}x
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={muted ? "Ativar som" : "Silenciar"}
            onClick={() => setMuted((m) => !m)}
          >
            {muted || volume === 0 ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
          </Button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => {
              setVolume(Number(e.target.value));
              setMuted(false);
            }}
            aria-label="Volume"
            className="accent-primary hidden w-24 sm:block"
          />
          {downloadUrl ? (
            <Button asChild variant="outline" size="sm">
              <a href={downloadUrl} rel="noopener">
                <Download aria-hidden /> Baixar<span className="hidden sm:inline"> original</span>
              </a>
            </Button>
          ) : null}
        </div>
      </div>

      {markers.some((m) => m.kind === "bookmark") ? (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Bookmark className="size-3.5" aria-hidden /> Toque nos pontos acima da onda para ir aos momentos marcados.
        </p>
      ) : null}
      {error ? (
        <p className="text-destructive text-sm">Não foi possível tocar o áudio. Atualize a página e tente de novo.</p>
      ) : null}
    </section>
  );
});
