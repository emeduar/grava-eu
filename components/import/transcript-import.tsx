"use client";

import { FileText, Loader2, UploadCloud } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { importTranscriptAction } from "@/lib/actions/organize";
import { dateFromFilename } from "@/lib/media/formats";
import { detectImportFormat, formatClock, parseTranscript, type ImportFormat, type ParsedTranscript } from "@/lib/transcript/formats";

const MAX_BYTES = 5 * 1024 * 1024;
const FORMAT_NAME: Record<ImportFormat, string> = { txt: "Texto", srt: "Legenda SRT", vtt: "Legenda WebVTT", json: "JSON" };

type Loaded = { name: string; content: string; format: ImportFormat; parsed: ParsedTranscript };

/** Data/hora local no formato do campo datetime-local ("2026-12-12T14:30"). */
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Importar uma transcrição pronta (spec 16): TXT, SRT, VTT ou JSON (Deepgram,
 * AssemblyAI ou { segments }). Mostra uma prévia antes de criar a conversa.
 */
export function TranscriptImport() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<Loaded | null>(null);
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState("");
  const [analyze, setAnalyze] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [pending, start] = useTransition();

  async function load(f: File) {
    if (f.size > MAX_BYTES) return void toast.error("O arquivo passa de 5 MB. Divida em partes menores.");
    const content = await f.text();
    const format = detectImportFormat(f.name, content);
    if (!format) return void toast.error("Não reconhecemos esse arquivo. Use TXT, SRT, VTT ou JSON.");
    const parsed = parseTranscript(content, format);
    setFile({ name: f.name, content, format, parsed });
    setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim().slice(0, 200) || "Transcrição importada");
    setWhen(toLocalInput(dateFromFilename(f.name) ?? new Date(f.lastModified || Date.now())));
  }

  function submit() {
    if (!file) return;
    const startedAt = when ? new Date(when).toISOString() : null;
    start(async () => {
      const r = await importTranscriptAction({ title, startedAt, format: file.format, content: file.content, analyze });
      if (!r.ok || !r.data) return void toast.error(r.ok ? "Não foi possível importar." : r.error);
      toast.success(`Transcrição importada com ${r.data.segments} falas.`);
      router.push(`/meetings/${r.data.meetingId}`);
    });
  }

  const segs = file?.parsed.segments ?? [];
  const speakers = new Set(segs.map((s) => s.speaker).filter(Boolean));
  const last = segs.at(-1);

  return (
    <div className="space-y-5">
      <div
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files[0];
          if (f) void load(f);
        }}
        className={`bg-card hover:bg-muted/40 flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-dashed p-8 text-center transition-colors ${dragging ? "border-primary bg-secondary/40" : ""}`}
      >
        <UploadCloud className="text-primary size-9" aria-hidden />
        <div className="space-y-1">
          <p className="font-semibold">Escolha ou arraste uma transcrição pronta</p>
          <p className="text-muted-foreground text-sm">
            TXT (“Nome: fala”), legendas SRT ou VTT, ou JSON exportado do Deepgram, AssemblyAI ou de outro serviço. Até 5 MB.
          </p>
        </div>
        <input
          ref={input}
          type="file"
          accept=".txt,.text,.srt,.vtt,.webvtt,.json,text/plain,text/vtt,application/json"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void load(f);
            e.target.value = "";
          }}
        />
      </div>

      {file ? (
        <div className="bg-card shadow-soft space-y-5 rounded-2xl border p-5">
          <div className="flex items-start gap-3">
            <span className="bg-secondary text-primary grid size-10 shrink-0 place-items-center rounded-xl">
              <FileText className="size-[18px]" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium">{file.name}</p>
              <p className="text-muted-foreground text-[13px]">
                {FORMAT_NAME[file.format]} · {segs.length} falas · {speakers.size || "sem"} {speakers.size === 1 ? "participante" : "participantes"}
                {last ? ` · ${formatClock(last.end)}` : ""}
              </p>
            </div>
          </div>

          {file.parsed.warnings.length ? (
            <Alert variant="warning">
              <ul className="list-disc space-y-1 pl-4 text-sm">
                {file.parsed.warnings.slice(0, 5).map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </Alert>
          ) : null}

          {segs.length ? (
            <div>
              <p className="mb-2 text-sm font-medium">Prévia</p>
              <ol className="bg-muted/40 max-h-56 space-y-2 overflow-y-auto rounded-xl p-3 text-sm">
                {segs.slice(0, 8).map((s, i) => (
                  <li key={i}>
                    <span className="text-muted-foreground font-mono text-xs">{formatClock(s.start)}</span>{" "}
                    {s.speaker ? <strong>{s.speaker}: </strong> : null}
                    {s.text}
                  </li>
                ))}
                {segs.length > 8 ? <li className="text-muted-foreground">… e mais {segs.length - 8} falas</li> : null}
              </ol>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="tr-title">Título da conversa</Label>
              <Input id="tr-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tr-when">Data e hora da conversa</Label>
              <Input id="tr-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            </div>
          </div>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="accent-primary mt-0.5 size-4" checked={analyze} onChange={(e) => setAnalyze(e.target.checked)} />
            <span>
              Gerar resumo, ata e plano de ação com IA
              <span className="text-muted-foreground block text-[13px]">Não gasta minutos de transcrição do seu plano.</span>
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setFile(null)} disabled={pending}>
              Trocar arquivo
            </Button>
            <Button onClick={submit} disabled={pending || !segs.length || !title.trim()}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : null} Importar transcrição
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
