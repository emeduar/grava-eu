/**
 * Formatos de transcrição (spec 16): leitura de transcrições prontas
 * (TXT, SRT, VTT, JSON) e exportação (TXT, SRT, VTT, JSON, Markdown, CSV).
 * Funções puras: usadas no navegador, nas rotas, na API e no MCP.
 */

export type ImportFormat = "txt" | "srt" | "vtt" | "json";
export type TranscriptExportFormat = "txt" | "srt" | "vtt" | "json" | "md" | "csv";

export type ParsedSegment = { start: number; end: number; speaker: string | null; text: string };
export type ParsedTranscript = { format: ImportFormat; segments: ParsedSegment[]; warnings: string[] };

export type ExportSegment = { start: number; end: number; speaker: string; text: string };
export type ExportMeta = { title: string; date?: string | null; durationSeconds?: number | null };

export const IMPORT_EXTENSIONS: Record<string, ImportFormat> = {
  txt: "txt",
  text: "txt",
  srt: "srt",
  vtt: "vtt",
  webvtt: "vtt",
  json: "json",
};

/** Palavras por segundo usadas para estimar o tempo quando o arquivo não traz horários. */
const WORDS_PER_SECOND = 2.5;
const MAX_TEXT = 20000;

export function detectImportFormat(filename: string, content: string): ImportFormat | null {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (IMPORT_EXTENSIONS[ext]) return IMPORT_EXTENSIONS[ext];
  const head = content.trimStart().slice(0, 200);
  if (head.startsWith("WEBVTT")) return "vtt";
  if (head.startsWith("{") || head.startsWith("[")) return "json";
  if (/^\d+\s*\r?\n\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(head)) return "srt";
  return content.trim() ? "txt" : null;
}

/** "01:02:03,450", "02:03.450", "1:02:03" ou "02:03" → segundos. */
export function parseTimestamp(raw: string): number | null {
  const m = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(raw.trim());
  if (!m) return null;
  const h = Number(m[1] ?? 0);
  const min = Number(m[2]);
  const s = Number(m[3]);
  const ms = m[4] ? Number(m[4].padEnd(3, "0")) : 0;
  if (min > 59 || s > 59) return null;
  return h * 3600 + min * 60 + s + ms / 1000;
}

function clean(text: string): string {
  return text
    .replace(/<\/?(?:b|i|u|c(?:\.[\w.-]+)?|lang[^>]*|ruby|rt)>/gi, "")
    .replace(/<\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3}>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TEXT);
}

/** Separa "Nome: fala" ou "<v Nome>fala</v>". Nomes longos demais não são nomes. */
export function splitSpeaker(text: string): { speaker: string | null; text: string } {
  const v = /^<v(?:\.[\w.-]+)?\s+([^>]{1,60})>([\s\S]*?)(?:<\/v>)?$/i.exec(text.trim());
  if (v) return { speaker: v[1].trim(), text: v[2] };
  const c = /^([A-Za-zÀ-ÿ0-9][\wÀ-ÿ .'()-]{0,40}?)\s*:\s+(\S[\s\S]*)$/.exec(text.trim());
  if (c && !/^\d+$/.test(c[1]) && c[1].split(/\s+/).length <= 5) return { speaker: c[1].trim(), text: c[2] };
  return { speaker: null, text };
}

function estimateDuration(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round((words / WORDS_PER_SECOND) * 10) / 10);
}

function parseCues(content: string, format: "srt" | "vtt"): ParsedTranscript {
  const warnings: string[] = [];
  const segments: ParsedSegment[] = [];
  const blocks = content.replace(/\r\n?/g, "\n").replace(/^﻿/, "").split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    const idx = lines.findIndex((l) => l.includes("-->"));
    if (idx < 0) continue; // cabeçalho WEBVTT, NOTE, STYLE, índices soltos
    const [a, b] = lines[idx].split("-->");
    const start = parseTimestamp(a);
    const end = parseTimestamp((b ?? "").trim().split(/\s+/)[0] ?? "");
    if (start === null || end === null) {
      warnings.push(`Horário inválido ignorado: "${lines[idx].slice(0, 60)}"`);
      continue;
    }
    const raw = lines.slice(idx + 1).join(" ");
    const { speaker, text } = splitSpeaker(raw);
    const t = clean(text);
    if (!t) continue;
    segments.push({ start, end: Math.max(end, start), speaker, text: t });
  }
  return { format, segments: mergeContinuations(segments), warnings };
}

/** Legendas costumam quebrar uma fala em vários blocos curtos: junta os da mesma pessoa sem pausa. */
function mergeContinuations(segments: ParsedSegment[]): ParsedSegment[] {
  const out: ParsedSegment[] = [];
  for (const s of segments) {
    const prev = out[out.length - 1];
    if (
      prev &&
      s.speaker === null &&
      prev.text.length + s.text.length < 600 &&
      s.start - prev.end <= 1 &&
      !/[.!?…]$/.test(prev.text)
    ) {
      prev.text = `${prev.text} ${s.text}`;
      prev.end = Math.max(prev.end, s.end);
    } else {
      out.push({ ...s });
    }
  }
  return out;
}

function parseTxt(content: string): ParsedTranscript {
  const segments: ParsedSegment[] = [];
  const warnings: string[] = [];
  let clock = 0;
  let hadTimes = false;
  const lines = content.replace(/\r\n?/g, "\n").replace(/^﻿/, "").split("\n");
  for (const line of lines) {
    let rest = line.trim();
    if (!rest) continue;
    // [00:01:02] ou (01:02) ou 00:01:02 - no início da linha
    let at: number | null = null;
    const tm = /^[[(]?(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)[\])]?\s*[-–—]?\s*/.exec(rest);
    if (tm) {
      at = parseTimestamp(tm[1]);
      if (at !== null) rest = rest.slice(tm[0].length);
    }
    const { speaker, text } = splitSpeaker(rest);
    const t = clean(text);
    if (!t) continue;
    const prev = segments[segments.length - 1];
    // Linha sem horário e sem nome continua a fala anterior
    if (prev && at === null && speaker === null && !hadTimes) {
      prev.text = `${prev.text} ${t}`.slice(0, MAX_TEXT);
      prev.end = prev.start + estimateDuration(prev.text);
      clock = prev.end;
      continue;
    }
    if (at !== null) hadTimes = true;
    const start = at ?? clock;
    const seg = { start, end: start + estimateDuration(t), speaker, text: t };
    if (prev && at !== null && prev.end > start) prev.end = Math.max(prev.start, start);
    segments.push(seg);
    clock = seg.end;
  }
  if (!hadTimes && segments.length) warnings.push("O arquivo não tem horários: os tempos foram estimados.");
  return { format: "txt", segments, warnings };
}

type JsonSeg = Record<string, unknown>;

function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  return null;
}

function parseJson(content: string): ParsedTranscript {
  const warnings: string[] = [];
  let data: unknown;
  try {
    data = JSON.parse(content.replace(/^﻿/, ""));
  } catch {
    return { format: "json", segments: [], warnings: ["O arquivo JSON está com erro de formato."] };
  }
  let list: JsonSeg[] = [];
  let ms = false;
  const obj = (data ?? {}) as Record<string, unknown>;
  if (Array.isArray(data)) list = data as JsonSeg[];
  else if (Array.isArray(obj.segments)) list = obj.segments as JsonSeg[];
  else if (Array.isArray(obj.utterances)) {
    list = obj.utterances as JsonSeg[];
    ms = true; // AssemblyAI usa milissegundos
  } else if (obj.results && Array.isArray((obj.results as Record<string, unknown>).utterances)) {
    list = (obj.results as Record<string, unknown>).utterances as JsonSeg[]; // Deepgram (segundos)
  } else if (Array.isArray(obj.transcript)) list = obj.transcript as JsonSeg[];

  const segments: ParsedSegment[] = [];
  let clock = 0;
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const text = clean(str(item.text ?? item.transcript ?? item.content) ?? "");
    if (!text) continue;
    let start = num(item.start ?? item.start_seconds ?? item.startTime);
    let end = num(item.end ?? item.end_seconds ?? item.endTime);
    if (ms) {
      start = start !== null ? start / 1000 : null;
      end = end !== null ? end / 1000 : null;
    }
    const speakerRaw = str(item.speaker ?? item.speaker_name ?? item.name);
    const speaker = speakerRaw && speakerRaw.trim() ? speakerRaw.trim().slice(0, 60) : null;
    const s = start ?? clock;
    const e = end !== null && end >= s ? end : s + estimateDuration(text);
    segments.push({ start: s, end: e, speaker, text });
    clock = e;
  }
  if (!list.length) warnings.push("Não encontramos a lista de falas no JSON (esperado: segments ou utterances).");
  return { format: "json", segments, warnings };
}

export function parseTranscript(content: string, format: ImportFormat): ParsedTranscript {
  const parsed =
    format === "srt" || format === "vtt" ? parseCues(content, format) : format === "json" ? parseJson(content) : parseTxt(content);
  // Falantes numéricos ("0", "1") viram "Participante N" no banco
  for (const s of parsed.segments) if (s.speaker && /^\d+$/.test(s.speaker)) s.speaker = `Participante ${Number(s.speaker) + 1}`;
  parsed.segments.sort((a, b) => a.start - b.start);
  return parsed;
}

// ---------------------------------------------------------------------------
// Exportação
// ---------------------------------------------------------------------------

function pad(n: number, size = 2) {
  return String(n).padStart(size, "0");
}

/** 3725.5 → "01:02:05,500" (SRT) ou "01:02:05.500" (VTT). */
export function formatCueTime(seconds: number, sep: "," | "."): string {
  const total = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(total / 3600000);
  const m = Math.floor((total % 3600000) / 60000);
  const s = Math.floor((total % 60000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)}${sep}${pad(total % 1000, 3)}`;
}

/** 3725 → "1:02:05"; 65 → "01:05". */
export function formatClock(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function csvCell(v: string | number): string {
  const s = String(v);
  // Evita fórmulas ao abrir no Excel (injeção de CSV)
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",;\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function formatTranscript(format: TranscriptExportFormat, segments: ExportSegment[], meta: ExportMeta): string {
  switch (format) {
    case "txt":
      return [
        meta.title,
        meta.date ? `Data: ${meta.date}` : null,
        "",
        ...segments.map((s) => `[${formatClock(s.start)}] ${s.speaker}: ${s.text}`),
        "",
      ]
        .filter((l) => l !== null)
        .join("\n");
    case "md":
      return [
        `# ${meta.title}`,
        meta.date ? `\n_${meta.date}_` : "",
        "",
        ...segments.map((s) => `**${s.speaker}** \`${formatClock(s.start)}\`  \n${s.text}\n`),
      ].join("\n");
    case "srt":
      return segments
        .map((s, i) => `${i + 1}\n${formatCueTime(s.start, ",")} --> ${formatCueTime(Math.max(s.end, s.start + 0.5), ",")}\n${s.speaker}: ${s.text}\n`)
        .join("\n");
    case "vtt":
      return [
        "WEBVTT",
        "",
        ...segments.map(
          (s) =>
            `${formatCueTime(s.start, ".")} --> ${formatCueTime(Math.max(s.end, s.start + 0.5), ".")}\n<v ${s.speaker.replace(/[<>]/g, "")}>${s.text.replace(/</g, "&lt;")}\n`,
        ),
      ].join("\n");
    case "csv":
      return (
        "﻿" +
        [
          ["inicio", "fim", "inicio_segundos", "fim_segundos", "participante", "texto"].join(";"),
          ...segments.map((s) =>
            [formatClock(s.start), formatClock(s.end), s.start.toFixed(2), s.end.toFixed(2), s.speaker, s.text].map(csvCell).join(";"),
          ),
        ].join("\r\n") +
        "\r\n"
      );
    case "json":
      return JSON.stringify(
        {
          title: meta.title,
          date: meta.date ?? null,
          duration_seconds: meta.durationSeconds ?? null,
          segments: segments.map((s) => ({ start: s.start, end: s.end, speaker: s.speaker, text: s.text })),
        },
        null,
        2,
      );
  }
}

export const TRANSCRIPT_MIME: Record<TranscriptExportFormat, string> = {
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  srt: "application/x-subrip; charset=utf-8",
  vtt: "text/vtt; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  json: "application/json; charset=utf-8",
};
