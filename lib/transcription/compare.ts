/**
 * Cálculos e relatório da comparação de provedores (funções puras), usados por
 * scripts/compare-transcription.ts. Ficam aqui para poderem ser testados.
 *
 * Regra de recomendação: menor nota ponderada =
 *   0,5 × WER + 0,2 × erro de diarização + 0,2 × custo normalizado + 0,1 × latência normalizada.
 */
import { countSpeakers } from "./normalize";
import type { NormalizedTranscript, TranscriptionProviderId } from "./types";
import { punctuationDensity, wordErrorRate } from "./wer";

export const SAMPLE_CATEGORIES = ["presencial", "online", "ligacao", "whatsapp", "ruidoso"] as const;
export type SampleCategory = (typeof SAMPLE_CATEGORIES)[number];

export const SCORE_WEIGHTS = { wer: 0.5, diarization: 0.2, cost: 0.2, latency: 0.1 } as const;

export type SampleMeta = { categoria?: SampleCategory | string; falantes?: number };

export type SampleResult = {
  sample: string;
  categoria: string | null;
  provider: TranscriptionProviderId;
  model: string;
  /** null quando não há transcrição de referência (<nome>.txt). */
  wer: number | null;
  werSemAcentos: number | null;
  speakersExpected: number | null;
  speakersFound: number;
  /** |encontrados − esperados| / esperados; null sem número esperado. */
  diarizationError: number | null;
  punctuationDensity: number;
  latencySeconds: number;
  audioSeconds: number | null;
  usdPerHour: number | null;
  costUsd: number | null;
  error: string | null;
};

/** Mede um resultado de transcrição contra a referência e os metadados da amostra. */
export function measureSample(args: {
  sample: string;
  meta: SampleMeta;
  reference: string | null;
  transcript: NormalizedTranscript;
  latencySeconds: number;
  usdPerHour: number | null;
}): SampleResult {
  const { transcript, reference, meta } = args;
  const text = transcript.segments.map((s) => s.text).join(" ");
  const found = countSpeakers(transcript.segments);
  const expected = meta.falantes && meta.falantes > 0 ? meta.falantes : null;
  const audioSeconds = transcript.durationSeconds;
  return {
    sample: args.sample,
    categoria: meta.categoria ?? null,
    provider: transcript.provider,
    model: transcript.model,
    wer: reference !== null ? wordErrorRate(reference, text) : null,
    werSemAcentos: reference !== null ? wordErrorRate(reference, text, { ignoreAccents: true }) : null,
    speakersExpected: expected,
    speakersFound: found,
    diarizationError: expected ? Math.abs(found - expected) / expected : null,
    punctuationDensity: punctuationDensity(text),
    latencySeconds: args.latencySeconds,
    audioSeconds,
    usdPerHour: args.usdPerHour,
    costUsd: args.usdPerHour !== null && audioSeconds !== null ? (args.usdPerHour * audioSeconds) / 3600 : null,
    error: null,
  };
}

export type ProviderSummary = {
  provider: TranscriptionProviderId;
  model: string;
  samples: number;
  failures: number;
  avgWer: number | null;
  avgWerSemAcentos: number | null;
  avgDiarizationError: number | null;
  avgPunctuationDensity: number | null;
  /** Latência ÷ duração do áudio (quanto menor, mais rápido). */
  avgRealtimeFactor: number | null;
  usdPerHour: number | null;
  normalizedCost: number;
  normalizedLatency: number;
  score: number;
};

function avg(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/**
 * Agrega por provedor e calcula a nota. Custo e latência são normalizados
 * pelo maior valor entre os provedores (0..1). Métricas ausentes contam 0
 * (elas faltam para todos os provedores igualmente, pois as amostras são as mesmas).
 * Ordena da menor (melhor) para a maior nota.
 */
export function summarizeResults(results: SampleResult[]): ProviderSummary[] {
  const byProvider = new Map<TranscriptionProviderId, SampleResult[]>();
  for (const r of results) byProvider.set(r.provider, [...(byProvider.get(r.provider) ?? []), r]);

  const partial = [...byProvider.entries()].map(([provider, rs]) => {
    const ok = rs.filter((r) => r.error === null);
    return {
      provider,
      model: ok[0]?.model ?? rs[0].model,
      samples: rs.length,
      failures: rs.length - ok.length,
      avgWer: avg(ok.map((r) => r.wer)),
      avgWerSemAcentos: avg(ok.map((r) => r.werSemAcentos)),
      avgDiarizationError: avg(ok.map((r) => r.diarizationError)),
      avgPunctuationDensity: avg(ok.map((r) => r.punctuationDensity)),
      avgRealtimeFactor: avg(ok.map((r) => (r.audioSeconds ? r.latencySeconds / r.audioSeconds : null))),
      usdPerHour: rs.find((r) => r.usdPerHour !== null)?.usdPerHour ?? null,
    };
  });

  const maxCost = Math.max(0, ...partial.map((p) => p.usdPerHour ?? 0));
  const maxRtf = Math.max(0, ...partial.map((p) => p.avgRealtimeFactor ?? 0));
  return partial
    .map((p) => {
      const normalizedCost = maxCost > 0 ? (p.usdPerHour ?? maxCost) / maxCost : 0;
      const normalizedLatency = maxRtf > 0 ? (p.avgRealtimeFactor ?? maxRtf) / maxRtf : 0;
      // Falhas contam como WER 1 nas amostras que falharam.
      const failureRate = p.samples ? p.failures / p.samples : 0;
      const wer = (p.avgWer ?? 0) * (1 - failureRate) + failureRate;
      const score =
        SCORE_WEIGHTS.wer * wer +
        SCORE_WEIGHTS.diarization * (p.avgDiarizationError ?? 0) +
        SCORE_WEIGHTS.cost * normalizedCost +
        SCORE_WEIGHTS.latency * normalizedLatency;
      return { ...p, normalizedCost, normalizedLatency, score };
    })
    .sort((a, b) => a.score - b.score);
}

const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);
const num = (v: number | null, d = 2) => (v === null ? "—" : v.toFixed(d));
const usd = (v: number | null, d = 3) => (v === null ? "—" : `US$ ${v.toFixed(d)}`);

/** Gera o relatório em Markdown (docs/TRANSCRIPTION-RESULTADOS.md). */
export function renderReport(results: SampleResult[], opts: { date: Date; folder: string }): string {
  const summary = summarizeResults(results);
  const samples = [...new Set(results.map((r) => r.sample))];
  const lines: string[] = [];
  lines.push("# Resultados da comparação de transcrição");
  lines.push("");
  lines.push(`Gerado em ${opts.date.toISOString().slice(0, 10)} pelo script \`scripts/compare-transcription.ts\`.`);
  lines.push(`Pasta de amostras: \`${opts.folder}\` (${samples.length} amostra(s)).`);
  lines.push("");
  if (samples.length < 10) {
    lines.push(
      `> Atenção: a especificação pede pelo menos 10 amostras reais em pt-BR (presencial, online, ligação, WhatsApp, ruidoso). Aqui há ${samples.length}.`,
    );
    lines.push("");
  }

  lines.push("## Por amostra");
  lines.push("");
  lines.push(
    "| Amostra | Categoria | Provedor | WER | WER sem acentos | Falantes (achados/esperados) | Pontuação / 100 palavras | Latência (s) | Áudio (s) | Custo | Erro |",
  );
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of results) {
    lines.push(
      `| ${r.sample} | ${r.categoria ?? "—"} | ${r.provider} (${r.model}) | ${pct(r.wer)} | ${pct(r.werSemAcentos)} | ${r.speakersFound}/${r.speakersExpected ?? "—"} | ${num(r.punctuationDensity, 1)} | ${num(r.latencySeconds, 1)} | ${num(r.audioSeconds, 0)} | ${usd(r.costUsd, 4)} | ${r.error ?? ""} |`,
    );
  }
  lines.push("");

  lines.push("## Médias por provedor");
  lines.push("");
  lines.push(
    "| Provedor | Modelo | Amostras | Falhas | WER médio | WER sem acentos | Erro de diarização | Pontuação / 100 palavras | Latência ÷ duração | US$/hora | Nota (menor = melhor) |",
  );
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const s of summary) {
    lines.push(
      `| ${s.provider} | ${s.model} | ${s.samples} | ${s.failures} | ${pct(s.avgWer)} | ${pct(s.avgWerSemAcentos)} | ${pct(s.avgDiarizationError)} | ${num(s.avgPunctuationDensity, 1)} | ${num(s.avgRealtimeFactor, 3)} | ${usd(s.usdPerHour)} | ${num(s.score, 3)} |`,
    );
  }
  lines.push("");

  lines.push("## Recomendação");
  lines.push("");
  lines.push(
    "Regra: menor nota = 0,5 × WER + 0,2 × erro de diarização + 0,2 × custo normalizado + 0,1 × latência normalizada (custo e latência divididos pelo maior valor entre os provedores; amostras com falha contam como WER 100%).",
  );
  lines.push("");
  if (summary.length === 0) lines.push("Nenhum resultado.");
  else if (summary.length === 1) {
    lines.push(`Só um provedor foi testado (${summary[0].provider}); rode com os dois para recomendar.`);
  } else {
    const [best, second] = summary;
    lines.push(
      `**Recomendado: ${best.provider} (${best.model})**, nota ${best.score.toFixed(3)} contra ${second.score.toFixed(3)} de ${second.provider}.`,
    );
    if (second.score - best.score < 0.02) {
      lines.push("");
      lines.push("A diferença é pequena (< 0,02): vale ouvir os trechos marcados e decidir também pela experiência.");
    }
  }
  if (!results.some((r) => r.wer !== null)) {
    lines.push("");
    lines.push("> Nenhuma amostra tinha transcrição de referência (`<nome>.txt`), então o WER não entrou na nota.");
  }
  lines.push("");
  return lines.join("\n");
}
