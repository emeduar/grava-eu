/**
 * Compara provedores de transcrição com amostras reais em pt-BR.
 *
 * Uso:
 *   node --env-file-if-exists=.env.local --import tsx scripts/compare-transcription.ts <pasta-de-amostras> [--only deepgram|assemblyai]
 *
 * Na pasta: áudios (mp3, m4a, wav, ogg, opus, webm) e, opcionalmente, para
 * cada `<nome>.<ext>`:
 *   - `<nome>.txt`  → transcrição humana de referência (para o WER);
 *   - `<nome>.json` → {"categoria": "presencial|online|ligacao|whatsapp|ruidoso", "falantes": 3}.
 *
 * Envio do áudio: se SAMPLES_BASE_URL estiver definida, os provedores baixam
 * `<SAMPLES_BASE_URL>/<arquivo>`; senão, os bytes são enviados direto
 * (Deepgram no corpo do pedido; AssemblyAI pelo endpoint de upload).
 *
 * Gera docs/TRANSCRIPTION-RESULTADOS.md.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { assemblyaiUploadBytes, createAssemblyAIProvider } from "../lib/transcription/assemblyai";
import { measureSample, renderReport, type SampleMeta, type SampleResult } from "../lib/transcription/compare";
import { ProviderError } from "../lib/providers/errors";
import { createDeepgramProvider, deepgramTranscribeBytes } from "../lib/transcription/deepgram";
import type { NormalizedTranscript, TranscriptionProvider, TranscriptionProviderId } from "../lib/transcription/types";

const AUDIO_MIME: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".webm": "audio/webm",
};

type Runner = {
  id: TranscriptionProviderId;
  provider: TranscriptionProvider;
  run(file: string, bytes: Uint8Array, mime: string, meta: SampleMeta): Promise<NormalizedTranscript>;
};

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function parseArgs(argv: string[]): { folder: string; only: TranscriptionProviderId | null } {
  let folder: string | null = null;
  let only: TranscriptionProviderId | null = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--only") {
      const v = argv[++i];
      if (v !== "deepgram" && v !== "assemblyai") fail('Uso: --only deepgram  ou  --only assemblyai');
      only = v;
    } else if (a.startsWith("--only=")) {
      const v = a.slice("--only=".length);
      if (v !== "deepgram" && v !== "assemblyai") fail('Uso: --only deepgram  ou  --only assemblyai');
      only = v;
    } else if (!folder) folder = a;
  }
  if (!folder) {
    fail(
      "Uso: node --env-file-if-exists=.env.local --import tsx scripts/compare-transcription.ts <pasta-de-amostras> [--only deepgram|assemblyai]",
    );
  }
  return { folder, only };
}

function buildRunners(only: TranscriptionProviderId | null): Runner[] {
  const dgKey = process.env.DEEPGRAM_API_KEY?.trim();
  const aaiKey = process.env.ASSEMBLYAI_API_KEY?.trim();
  const wanted: TranscriptionProviderId[] = only ? [only] : ["deepgram", "assemblyai"];
  const missing: string[] = [];
  if (wanted.includes("deepgram") && !dgKey) missing.push("DEEPGRAM_API_KEY");
  if (wanted.includes("assemblyai") && !aaiKey) missing.push("ASSEMBLYAI_API_KEY");
  if (missing.length > 0) {
    fail(
      [
        "Não dá para rodar a comparação: faltam as chaves dos serviços de transcrição.",
        ...missing.map((k) => `  - ${k}`),
        "Coloque-as no arquivo .env.local (veja docs/TRANSCRIPTION.md).",
        "Para testar só um serviço, use --only deepgram ou --only assemblyai.",
      ].join("\n"),
    );
  }

  const baseUrl = process.env.SAMPLES_BASE_URL?.trim().replace(/\/+$/, "");
  const urlFor = (file: string) => `${baseUrl}/${encodeURIComponent(file)}`;
  const runners: Runner[] = [];

  if (wanted.includes("deepgram") && dgKey) {
    const opts = { apiKey: dgKey, model: process.env.DEEPGRAM_MODEL?.trim() || undefined };
    const provider = createDeepgramProvider(opts);
    runners.push({
      id: "deepgram",
      provider,
      run: (file, bytes, mime, meta) => {
        const input = { language: "pt-BR", expectedSpeakers: meta.falantes ?? null };
        return baseUrl
          ? provider.transcribe({ ...input, audioUrl: urlFor(file) })
          : deepgramTranscribeBytes(opts, bytes, mime, input);
      },
    });
  }
  if (wanted.includes("assemblyai") && aaiKey) {
    const opts = { apiKey: aaiKey, model: process.env.ASSEMBLYAI_MODEL?.trim() || undefined };
    const provider = createAssemblyAIProvider(opts);
    runners.push({
      id: "assemblyai",
      provider,
      run: async (file, bytes, _mime, meta) => {
        const audioUrl = baseUrl ? urlFor(file) : await assemblyaiUploadBytes(opts, bytes);
        return provider.transcribe({ audioUrl, language: "pt-BR", expectedSpeakers: meta.falantes ?? null });
      },
    });
  }
  return runners;
}

async function readOptional(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch {
    return null;
  }
}

async function main() {
  const { folder, only } = parseArgs(process.argv.slice(2));
  const runners = buildRunners(only);

  let entries: string[];
  try {
    entries = await readdir(folder);
  } catch {
    fail(`Pasta não encontrada: ${folder}`);
  }
  const audios = entries.filter((f) => AUDIO_MIME[path.extname(f).toLowerCase()]).sort();
  if (audios.length === 0) fail(`Nenhum áudio (mp3, m4a, wav, ogg, opus, webm) em ${folder}.`);
  if (audios.length < 10) {
    console.warn(`Aviso: só ${audios.length} amostra(s). A especificação pede pelo menos 10 em pt-BR.`);
  }

  const results: SampleResult[] = [];
  for (const file of audios) {
    const name = path.basename(file, path.extname(file));
    const bytes = new Uint8Array(await readFile(path.join(folder, file)));
    const mime = AUDIO_MIME[path.extname(file).toLowerCase()];
    const reference = await readOptional(path.join(folder, `${name}.txt`));
    const metaRaw = await readOptional(path.join(folder, `${name}.json`));
    let meta: SampleMeta = {};
    if (metaRaw) {
      try {
        meta = JSON.parse(metaRaw) as SampleMeta;
      } catch {
        console.warn(`Aviso: ${name}.json não é um JSON válido; ignorado.`);
      }
    }

    for (const runner of runners) {
      process.stdout.write(`${file} → ${runner.id}... `);
      const t0 = performance.now();
      try {
        const transcript = await runner.run(file, bytes, mime, meta);
        const latencySeconds = (performance.now() - t0) / 1000;
        const r = measureSample({
          sample: file,
          meta,
          reference,
          transcript,
          latencySeconds,
          usdPerHour: runner.provider.usdPerHour,
        });
        results.push(r);
        console.log(`ok (${latencySeconds.toFixed(1)} s, ${r.speakersFound} voz(es))`);
      } catch (err) {
        const message =
          err instanceof ProviderError
            ? `${err.message}: ${err.userMessage}`
            : err instanceof Error
              ? err.message
              : String(err);
        console.log(`falhou — ${message}`);
        results.push({
          sample: file,
          categoria: meta.categoria ?? null,
          provider: runner.id,
          model: runner.provider.model,
          wer: null,
          werSemAcentos: null,
          speakersExpected: meta.falantes ?? null,
          speakersFound: 0,
          diarizationError: null,
          punctuationDensity: 0,
          latencySeconds: (performance.now() - t0) / 1000,
          audioSeconds: null,
          usdPerHour: runner.provider.usdPerHour,
          costUsd: null,
          error: message.replace(/\|/g, "/"),
        });
      }
    }
  }

  const out = path.join(process.cwd(), "docs", "TRANSCRIPTION-RESULTADOS.md");
  await writeFile(out, renderReport(results, { date: new Date(), folder }), "utf8");
  console.log(`\nRelatório salvo em ${path.relative(process.cwd(), out)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
