/**
 * Formatos aceitos na importação (spec 6.1) e detecção de origem (spec 6.2).
 * Puro (sem APIs do navegador) para ser testado e usado no cliente e no servidor.
 *
 * Etapa 2: áudio e vídeo. Transcrições, documentos e planilhas (TXT, SRT, PDF,
 * CSV...) entram junto com a transcrição, na etapa 3.
 */

export type ImportSource =
  "device" | "whatsapp" | "phone_call" | "voice_recorder" | "telegram" | "video_call" | "other";

export const SOURCE_LABELS: Record<ImportSource, string> = {
  device: "Arquivos do aparelho",
  whatsapp: "WhatsApp",
  phone_call: "Ligação gravada",
  voice_recorder: "Gravador de voz",
  telegram: "Telegram",
  video_call: "Reunião online (Zoom, Meet, Teams)",
  other: "Outra origem",
};

const AUDIO: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  flac: "audio/flac",
  amr: "audio/amr",
  "3gp": "audio/3gpp",
  weba: "audio/webm",
};

const VIDEO: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  avi: "video/x-msvideo",
  mkv: "video/x-matroska",
};

export const ACCEPTED_EXTENSIONS = [...Object.keys(AUDIO), ...Object.keys(VIDEO)];

/** Valor para o atributo `accept` do <input type="file">. */
export const ACCEPT_ATTR = ["audio/*", "video/*", ...ACCEPTED_EXTENSIONS.map((e) => `.${e}`)].join(",");

export function extensionOf(filename: string): string {
  const m = /\.([a-z0-9]{1,5})$/i.exec(filename.trim());
  return m ? m[1].toLowerCase() : "";
}

/**
 * Tipo do arquivo normalizado. Navegadores costumam informar vazio ou
 * "application/octet-stream" para .opus do WhatsApp e .m4a de gravadores.
 */
export function normalizeMime(filename: string, browserType: string): string | null {
  const ext = extensionOf(filename);
  if (AUDIO[ext]) return AUDIO[ext];
  if (VIDEO[ext]) return VIDEO[ext];
  // Com extensão conhecida, não confie no MIME genérico do navegador:
  // por exemplo, .ts pode ser reportado como video/mp2t embora aqui não seja aceito.
  if (ext) return null;
  const t = browserType.toLowerCase().split(";")[0].trim();
  if (/^(audio|video)\/[a-z0-9.+-]+$/.test(t)) return t === "audio/x-m4a" ? "audio/mp4" : t;
  return null;
}

export function isVideo(mime: string): boolean {
  return mime.startsWith("video/");
}

/** Detecta a origem pelo nome do arquivo (padrões de WhatsApp, gravadores e apps de ligação). */
export function detectSource(filename: string): ImportSource {
  const n = filename.toLowerCase();
  if (/^ptt-\d{8}-wa\d+/.test(n) || /^aud-\d{8}-wa\d+/.test(n) || n.includes("whatsapp") || /-wa\d{4}\./.test(n))
    return "whatsapp";
  if (/(call|chamada|liga[cç][aã]o|callrec|call_recording|record_?call|grava[cç][aã]o de chamada)/.test(n))
    return "phone_call";
  if (n.startsWith("telegram") || /^audio_\d+@\d{2}-\d{2}-\d{4}/.test(n)) return "telegram";
  if (/(zoom|gmt\d{8}|meet|teams|recording\.(mp4|m4a)$)/.test(n)) return "video_call";
  if (/^(rec|voice|nova grava|gravação|gravacao|recording)[\s_-]?\d*/.test(n)) return "voice_recorder";
  return "device";
}

/** Data original da gravação quando o nome do arquivo a contém (ex.: PTT-20241212-WA0001.opus). */
export function dateFromFilename(filename: string): Date | null {
  const m =
    /(20\d{2})[-_]?(0[1-9]|1[0-2])[-_]?(0[1-9]|[12]\d|3[01])(?:[-_ ]?([01]\d|2[0-3])[-_.:h]?([0-5]\d)(?:[-_.:m]?([0-5]\d))?)?/.exec(
      filename,
    );
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h ?? 12), Number(mi ?? 0), Number(s ?? 0));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Título amigável a partir do nome do arquivo. */
export function titleFromFilename(filename: string, source: ImportSource): string {
  const raw = filename.replace(/\.[^.]+$/, "").trim();
  if (source === "whatsapp" && /^(ptt|aud)-\d{8}-wa\d+$/i.test(raw)) return "Áudio do WhatsApp";
  const base = raw
    .replace(/[_]+/g, " ")
    .replace(/(?<=[a-zà-ú])-(?=[a-zà-ú])/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (base.charAt(0).toUpperCase() + base.slice(1)).slice(0, 200) || "Arquivo importado";
}

export type FileLimits = { maxFileBytes: number; maxDurationSeconds: number; maxBatchFiles: number; audioRetentionDays?: number | null };

export type ValidationResult = { ok: true; mime: string } | { ok: false; error: string };

export function validateFile(file: { name: string; type: string; size: number }, limits: FileLimits): ValidationResult {
  const mime = normalizeMime(file.name, file.type);
  if (!mime)
    return {
      ok: false,
      error:
        "Formato não aceito. Envie áudio (MP3, M4A, WAV, OGG, OPUS, AAC, FLAC) ou vídeo (MP4, MOV, WEBM, MKV, AVI).",
    };
  if (file.size <= 0) return { ok: false, error: "O arquivo está vazio." };
  if (file.size > limits.maxFileBytes)
    return { ok: false, error: `O arquivo passa do limite de ${formatBytes(limits.maxFileBytes)} do seu plano.` };
  return { ok: true, mime };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString("pt-BR", { maximumFractionDigits: v < 10 ? 1 : 0 })} ${units[i]}`;
}

/** Converte os códigos de erro das funções do banco em mensagens para o usuário. */
export function uploadErrorMessage(code: string | undefined): string {
  switch (code) {
    case "file_too_large":
      return "O arquivo passa do limite de tamanho do seu plano.";
    case "too_long":
      return "O arquivo passa da duração máxima do seu plano (4 horas).";
    case "storage_full":
      return "Seu espaço de armazenamento acabou. Exclua áudios antigos (as transcrições ficam) ou mude de plano.";
    case "unsupported_type":
      return "Formato não aceito.";
    case "empty_file":
      return "O arquivo está vazio.";
    case "upload_missing":
    case "size_mismatch":
      return "O envio não chegou completo. Tente de novo; ele continua de onde parou.";
    case "no_organization":
      return "Sua conta ainda não tem uma organização. Saia e entre de novo.";
    case "offline":
      return "Sem conexão com a internet. O envio continua quando a conexão voltar.";
    default:
      return "Não foi possível enviar agora. Tente de novo em instantes.";
  }
}
