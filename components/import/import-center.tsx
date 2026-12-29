"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileAudio,
  FileVideo,
  Loader2,
  RotateCcw,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { discardPendingUpload } from "@/lib/actions/uploads";
import {
  ACCEPT_ATTR,
  dateFromFilename,
  detectSource,
  formatBytes,
  isVideo,
  SOURCE_LABELS,
  titleFromFilename,
  uploadErrorMessage,
  validateFile,
  type FileLimits,
  type ImportSource,
} from "@/lib/media/formats";
import { PipelineError, runUploadPipeline, type PipelineStage } from "@/lib/upload/pipeline";
import { cn } from "@/lib/utils";
import { formatMinutes } from "@/lib/format";
import type { UsageSummary } from "@/lib/data/dashboard";

type ItemStatus = "queued" | "hashing" | "uploading" | "confirming" | "done" | "duplicate" | "error" | "canceled";

type Item = {
  id: string;
  file: File;
  mime: string;
  source: ImportSource;
  status: ItemStatus;
  progress: number;
  error?: string;
  meetingId?: string;
  duplicateOf?: { meetingId: string; title: string; createdAt: string };
  sha256?: string;
  allowDuplicate?: boolean;
};

export type InterruptedUpload = {
  recordingId: string;
  meetingId: string;
  filename: string;
  sizeBytes: number;
  createdAt: string;
};

const CONCURRENCY = 2;
const SOURCE_OPTIONS: ImportSource[] = [
  "device",
  "whatsapp",
  "phone_call",
  "voice_recorder",
  "telegram",
  "video_call",
  "other",
];

/** Duração lida pelo próprio navegador (melhor esforço, para checar o limite de 4 h antes de enviar). */
function readDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const el = document.createElement(isVideo(file.type) ? "video" : "audio");
    const url = URL.createObjectURL(file);
    const done = (v?: number) => {
      URL.revokeObjectURL(url);
      resolve(v && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined);
    };
    const t = window.setTimeout(() => done(), 4000);
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      window.clearTimeout(t);
      done(el.duration);
    };
    el.onerror = () => {
      window.clearTimeout(t);
      done();
    };
    el.src = url;
  });
}

function stageToStatus(s: PipelineStage): ItemStatus {
  if (s === "hashing") return "hashing";
  if (s === "confirming") return "confirming";
  return "uploading";
}

export function ImportCenter({
  limits,
  interrupted,
  usage,
}: {
  limits: FileLimits;
  interrupted: InterruptedUpload[];
  usage: UsageSummary | null;
}) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [batchSource, setBatchSource] = useState<ImportSource | "auto">("auto");
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const running = useRef(new Set<string>());
  const controllers = useRef(new Map<string, AbortController>());

  const patch = useCallback((id: string, p: Partial<Item>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...p } : it)));
  }, []);

  const processItem = useCallback(
    async (item: Item) => {
      running.current.add(item.id);
      const ctrl = new AbortController();
      controllers.current.set(item.id, ctrl);
      try {
        const duration = await readDuration(item.file);
        if (duration && duration > limits.maxDurationSeconds) {
          patch(item.id, { status: "error", error: uploadErrorMessage("too_long") });
          return;
        }
        const recorded =
          dateFromFilename(item.file.name) ?? (item.file.lastModified ? new Date(item.file.lastModified) : null);
        const result = await runUploadPipeline({
          blob: item.file,
          sha256: item.sha256,
          meta: {
            kind: "import",
            title: titleFromFilename(item.file.name, item.source),
            filename: item.file.name.slice(0, 255),
            mimeType: item.mime,
            source: item.source,
            recordedAt: recorded?.toISOString(),
            durationSeconds: duration,
            allowDuplicate: item.allowDuplicate ?? false,
          },
          signal: ctrl.signal,
          onStage: (s) =>
            patch(item.id, s === "uploading" ? { status: "uploading", progress: 0 } : { status: stageToStatus(s) }),
          onProgress: (f) => patch(item.id, { progress: f }),
        });
        if (result.status === "duplicate") {
          patch(item.id, {
            status: "duplicate",
            sha256: result.sha256,
            duplicateOf: { meetingId: result.meetingId, title: result.title, createdAt: result.createdAt },
          });
        } else {
          patch(item.id, { status: "done", progress: 1, meetingId: result.meetingId, sha256: result.sha256 });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          patch(item.id, { status: "canceled" });
        } else {
          const code = err instanceof PipelineError ? err.code : "network";
          patch(item.id, { status: "error", error: uploadErrorMessage(code) });
        }
      } finally {
        running.current.delete(item.id);
        controllers.current.delete(item.id);
      }
    },
    [limits.maxDurationSeconds, patch],
  );

  // Fila: até 2 envios ao mesmo tempo
  useEffect(() => {
    const free = CONCURRENCY - running.current.size;
    if (free <= 0) return;
    const next = items.filter((i) => i.status === "queued" && !running.current.has(i.id)).slice(0, free);
    next.forEach((i) => {
      patch(i.id, { status: "hashing", progress: 0 });
      processItem(i);
    });
  }, [items, patch, processItem]);

  // Volta a enviar sozinho quando a internet volta
  useEffect(() => {
    const onOnline = () =>
      setItems((prev) =>
        prev.map((i) =>
          i.status === "error" && i.error === uploadErrorMessage("offline") ? { ...i, status: "queued" } : i,
        ),
      );
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // Não deixa fechar a aba no meio do envio
  const busy = items.some((i) => ["hashing", "uploading", "confirming"].includes(i.status));
  useEffect(() => {
    if (!busy) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [busy]);

  const allDone = items.length > 0 && items.every((i) => ["done", "duplicate", "error", "canceled"].includes(i.status));
  useEffect(() => {
    if (allDone && items.some((i) => i.status === "done")) router.refresh();
  }, [allDone, items, router]);

  function addFiles(list: FileList | File[]) {
    setNotice(null);
    const files = Array.from(list);
    const pending = items.filter((i) => !["done", "duplicate", "error", "canceled"].includes(i.status)).length;
    const room = Math.max(0, limits.maxBatchFiles - pending);
    if (files.length > room)
      setNotice(`Você pode importar até ${limits.maxBatchFiles} arquivos por vez. Adicionamos os primeiros ${room}.`);
    const added: Item[] = files.slice(0, room).map((file) => {
      const v = validateFile(file, limits);
      const source = batchSource === "auto" ? detectSource(file.name) : batchSource;
      return {
        id: crypto.randomUUID(),
        file,
        mime: v.ok ? v.mime : "",
        source,
        status: v.ok ? "queued" : "error",
        progress: 0,
        error: v.ok ? undefined : v.error,
      };
    });
    setItems((prev) => [...added, ...prev]);
  }

  function cancel(id: string) {
    controllers.current.get(id)?.abort();
    patch(id, { status: "canceled" });
  }

  async function discard(meetingId: string) {
    const res = await discardPendingUpload(meetingId);
    if (res.ok) {
      toast("Envio descartado.");
      router.refresh();
    } else toast.error("Não foi possível descartar.");
  }

  const counts = {
    done: items.filter((i) => i.status === "done").length,
    total: items.length,
  };

  return (
    <div className="space-y-6">
      {interrupted.length > 0 ? (
        <section
          aria-labelledby="interrupted-title"
          className="border-warning/40 bg-warning/10 shadow-soft space-y-3 rounded-2xl border p-5"
        >
          <div className="space-y-1 text-sm">
            <h2 id="interrupted-title" className="font-medium">
              Envios interrompidos
            </h2>
            <p className="text-muted-foreground">
              Selecione o mesmo arquivo de novo: o envio continua de onde parou, sem começar do zero.
            </p>
          </div>
          <ul className="space-y-2">
            {interrupted.map((u) => (
              <li
                key={u.recordingId}
                className="bg-card flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 text-sm"
              >
                <span className="min-w-0 truncate">
                  <strong>{u.filename}</strong> · {formatBytes(u.sizeBytes)}
                </span>
                <span className="flex gap-2">
                  <Button size="sm" onClick={() => inputRef.current?.click()}>
                    <UploadCloud aria-hidden /> Selecionar arquivo
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Descartar ${u.filename}`}
                    onClick={() => discard(u.meetingId)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "bg-card shadow-soft flex flex-col items-center gap-4 rounded-3xl border-2 border-dashed px-6 py-10 text-center transition-colors",
          dragging ? "border-primary bg-secondary" : "border-border",
        )}
      >
        <span className="bg-secondary text-primary grid size-14 place-items-center rounded-full">
          <UploadCloud className="size-7" aria-hidden />
        </span>
        <div className="space-y-1">
          {limits.audioRetentionDays ? <Alert variant="warning"><p>O áudio enviado será apagado após {limits.audioRetentionDays} dias. A transcrição e os documentos permanecem na conversa.</p></Alert> : null}
          <p className="text-lg font-semibold">
            <span className="hidden md:inline">Arraste seus arquivos aqui</span>
            <span className="md:hidden">Escolha áudios ou vídeos</span>
          </p>
          <p className="text-muted-foreground text-sm">
            MP3, M4A, WAV, OGG, OPUS (WhatsApp), AAC, FLAC, MP4, MOV, WEBM, MKV · até {formatBytes(limits.maxFileBytes)}{" "}
            e 4 horas por arquivo · até {limits.maxBatchFiles} por vez
          </p>
          {usage ? (
            <p className="text-muted-foreground text-sm">
              Restam {formatMinutes(Math.max(Math.floor(usage.minutesLimitSeconds / 60) - Math.floor(usage.minutesUsedSeconds / 60), 0) * 60)} de transcrição neste mês
              (plano {usage.planName}).
            </p>
          ) : null}
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT_ATTR}
          className="sr-only"
          id="import-input"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <Button type="button" size="lg" onClick={() => inputRef.current?.click()}>
          Selecionar arquivos
        </Button>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="batch-source" className="block text-sm font-medium">
          De onde vêm os arquivos?
        </label>
        <select
          id="batch-source"
          value={batchSource}
          onChange={(e) => setBatchSource(e.target.value as ImportSource | "auto")}
          className="border-input bg-card h-11 w-full rounded-xl border px-3 text-sm md:max-w-sm"
        >
          <option value="auto">Detectar automaticamente pelo nome</option>
          {SOURCE_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {SOURCE_LABELS[s]}
            </option>
          ))}
        </select>
        <p className="text-muted-foreground text-xs">
          No WhatsApp, abra a conversa, toque no áudio e use “Compartilhar” → “Salvar em Arquivos”. Depois selecione
          aqui.
        </p>
      </div>

      {notice ? (
        <Alert variant="warning">
          <p>{notice}</p>
        </Alert>
      ) : null}

      {items.length > 0 ? (
        <section aria-labelledby="queue-title" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="queue-title" className="text-lg font-semibold">
              Arquivos
            </h2>
            <p className="text-muted-foreground text-sm" aria-live="polite">
              {counts.done} de {counts.total} concluído{counts.total === 1 ? "" : "s"}
            </p>
          </div>
          <ul className="bg-card shadow-soft divide-y rounded-2xl border">
            {items.map((it) => (
              <ImportRow
                key={it.id}
                item={it}
                onCancel={() => cancel(it.id)}
                onRetry={() => patch(it.id, { status: "queued", error: undefined, progress: 0 })}
                onForce={() => patch(it.id, { status: "queued", allowDuplicate: true, duplicateOf: undefined })}
                onRemove={() => setItems((p) => p.filter((x) => x.id !== it.id))}
                onSource={(s) => patch(it.id, { source: s })}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function ImportRow({
  item,
  onCancel,
  onRetry,
  onForce,
  onRemove,
  onSource,
}: {
  item: Item;
  onCancel: () => void;
  onRetry: () => void;
  onForce: () => void;
  onRemove: () => void;
  onSource: (s: ImportSource) => void;
}) {
  const Icon = isVideo(item.mime) ? FileVideo : FileAudio;
  const active = ["hashing", "uploading", "confirming"].includes(item.status);
  const pct = Math.round(item.progress * 100);
  const statusText: Record<ItemStatus, string> = {
    queued: "Na fila",
    hashing: `Verificando o arquivo… ${pct}%`,
    uploading: `Enviando… ${pct}%`,
    confirming: "Conferindo…",
    done: "Importado · preparando o áudio",
    duplicate: "Este arquivo já foi importado",
    error: item.error ?? "Erro",
    canceled: "Cancelado",
  };

  return (
    <li className="space-y-2 p-4">
      <div className="flex items-start gap-3">
        <span className="bg-secondary text-primary grid size-10 shrink-0 place-items-center rounded-xl">
          <Icon className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="truncate font-medium">{item.file.name}</p>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
            <span>{formatBytes(item.file.size)}</span>
            {item.mime ? <span aria-hidden>·</span> : null}
            {!item.mime ? null : item.status === "queued" || item.status === "error" || item.status === "canceled" ? (
              <select
                aria-label={`Origem de ${item.file.name}`}
                value={item.source}
                onChange={(e) => onSource(e.target.value as ImportSource)}
                className="rounded-md bg-transparent py-0.5 text-[13px] underline decoration-dotted underline-offset-4"
              >
                {SOURCE_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {SOURCE_LABELS[s]}
                  </option>
                ))}
              </select>
            ) : (
              <span>{SOURCE_LABELS[item.source]}</span>
            )}
          </div>
          <p
            className={cn(
              "flex items-start gap-1.5 text-sm [&_svg]:mt-[3px]",
              item.status === "error" && "text-destructive",
              item.status === "done" && "text-success",
              item.status === "duplicate" && "text-warning-foreground dark:text-warning",
            )}
          >
            {active ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
            {item.status === "done" ? <CheckCircle2 className="size-3.5" aria-hidden /> : null}
            {item.status === "duplicate" ? <Copy className="size-3.5" aria-hidden /> : null}
            {item.status === "error" ? <AlertTriangle className="size-3.5" aria-hidden /> : null}
            {statusText[item.status]}
          </p>
        </div>
        {active ? (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={`Cancelar ${item.file.name}`}
            onClick={onCancel}
          >
            <X aria-hidden />
          </Button>
        ) : item.status !== "done" ? (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={`Remover ${item.file.name} da lista`}
            onClick={onRemove}
          >
            <X aria-hidden />
          </Button>
        ) : null}
      </div>

      {active ? (
        <div
          role="progressbar"
          aria-label={`Progresso de ${item.file.name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="bg-muted h-1.5 w-full overflow-hidden rounded-full"
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width]",
              item.status === "hashing" ? "bg-muted-foreground/50" : "bg-primary",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}

      {item.status === "done" && item.meetingId ? (
        <Button asChild size="sm" variant="secondary">
          <Link href={`/meetings/${item.meetingId}`} prefetch>
            Abrir conversa
          </Link>
        </Button>
      ) : null}
      {item.status === "duplicate" && item.duplicateOf ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">
            Já está em “{item.duplicateOf.title}”, importado em{" "}
            {new Date(item.duplicateOf.createdAt).toLocaleDateString("pt-BR")}.
          </span>
          <Button asChild size="sm" variant="secondary">
            <Link href={`/meetings/${item.duplicateOf.meetingId}`} prefetch>
              Abrir existente
            </Link>
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onForce}>
            Importar mesmo assim
          </Button>
        </div>
      ) : null}
      {item.status === "error" || item.status === "canceled" ? (
        item.mime ? (
          <Button type="button" size="sm" variant="outline" onClick={onRetry}>
            <RotateCcw aria-hidden /> Tentar de novo
          </Button>
        ) : null
      ) : null}
    </li>
  );
}
