import { spawn } from "node:child_process";

const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";

function run(
  cmd: string,
  args: string[],
  opts: { collectStdout?: boolean; onStdout?: (b: Buffer) => void } = {},
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let stderr = "";
    p.stdout.on("data", (b: Buffer) => {
      if (opts.onStdout) opts.onStdout(b);
      else if (opts.collectStdout !== false) out.push(b);
    });
    p.stderr.on("data", (b: Buffer) => {
      stderr = (stderr + b.toString()).slice(-4000);
    });
    p.on("error", reject);
    p.on("close", (code) => {
      if (code === 0) resolve({ stdout: Buffer.concat(out).toString(), stderr });
      else reject(new Error(`${cmd} saiu com código ${code}: ${stderr.slice(-500)}`));
    });
  });
}

export type ProbeResult = {
  durationSeconds: number | null;
  hasAudio: boolean;
  hasVideo: boolean;
  formatName: string | null;
};

export async function probe(file: string): Promise<ProbeResult> {
  const { stdout } = await run(FFPROBE, [
    "-v",
    "error",
    "-show_entries",
    "format=duration,format_name:stream=codec_type",
    "-of",
    "json",
    file,
  ]);
  const j = JSON.parse(stdout) as {
    format?: { duration?: string; format_name?: string };
    streams?: { codec_type?: string }[];
  };
  const d = Number(j.format?.duration);
  return {
    durationSeconds: Number.isFinite(d) && d > 0 ? d : null,
    hasAudio: (j.streams ?? []).some((s) => s.codec_type === "audio"),
    hasVideo: (j.streams ?? []).some((s) => s.codec_type === "video"),
    formatName: j.format?.format_name ?? null,
  };
}

/**
 * Extrai/convert o áudio para AAC mono em M4A: toca em qualquer navegador
 * (inclusive Safari/iPhone) e é aceito pelos provedores de transcrição.
 * Também "conserta" gravações recuperadas sem cabeçalho de duração.
 */
export async function extractAudio(input: string, output: string): Promise<void> {
  await run(FFMPEG, [
    "-hide_banner",
    "-y",
    "-i",
    input,
    "-vn",
    "-map",
    "0:a:0",
    "-ac",
    "1",
    "-ar",
    "24000",
    "-c:a",
    "aac",
    "-b:a",
    "48k",
    "-movflags",
    "+faststart",
    output,
  ]);
}

/** Picos para desenhar a forma de onda no player (valores de 0 a 1). */
export async function computePeaks(input: string, count = 240): Promise<number[]> {
  // Lê a 8 kHz e guarda o pico de cada janela de 10 ms (100 valores por segundo),
  // sem manter o áudio inteiro na memória.
  const WINDOW = 80;
  const samples: number[] = [];
  let carry = Buffer.alloc(0);
  let winMax = 0;
  let winCount = 0;
  await run(
    FFMPEG,
    ["-hide_banner", "-v", "error", "-i", input, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
    {
      onStdout: (b) => {
        const buf = carry.length ? Buffer.concat([carry, b]) : b;
        const usable = buf.length - (buf.length % 2);
        for (let i = 0; i < usable; i += 2) {
          const v = Math.abs(buf.readInt16LE(i)) / 32768;
          if (v > winMax) winMax = v;
          if (++winCount === WINDOW) {
            samples.push(winMax);
            winMax = 0;
            winCount = 0;
          }
        }
        carry = Buffer.from(buf.subarray(usable));
      },
    },
  );
  if (winCount > 0) samples.push(winMax);
  if (samples.length === 0) return [];
  const per = samples.length / count;
  const peaks: number[] = [];
  for (let i = 0; i < count; i++) {
    const start = Math.floor(i * per);
    const end = Math.max(start + 1, Math.floor((i + 1) * per));
    let m = 0;
    for (let k = start; k < end && k < samples.length; k++) m = Math.max(m, samples[k]);
    peaks.push(m);
  }
  // Normaliza pelo percentil 95: um estalo isolado não achata o resto da onda.
  const sorted = [...peaks].sort((a, b) => a - b);
  const ref = Math.max(sorted[Math.floor(sorted.length * 0.95)] ?? 0, 0.0001);
  return peaks.map((p) => Math.round(Math.min(1, p / ref) * 1000) / 1000);
}
