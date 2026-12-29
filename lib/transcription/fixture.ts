/**
 * Provedor de TESTE (fixture). Somente para testes automatizados e demonstrações:
 * devolve sempre a mesma conversa em português, com `isTest: true`, para a
 * interface mostrar o aviso de "dados de teste". Nunca usar em produção —
 * `getTranscriptionProvider` só o libera com ALLOW_TEST_PROVIDERS=1.
 */
import { NORMALIZE_DEFAULTS, weightedConfidence } from "./normalize";
import type {
  NormalizedTranscript,
  SegmentFlag,
  TranscribeInput,
  TranscriptSegment,
  TranscriptionProvider,
} from "./types";

export const FIXTURE_MODEL = "fixture-v1";
export const FIXTURE_DEFAULT_DURATION_SECONDS = 180;

export type FixtureLine = {
  speaker: "0" | "1" | "2";
  text: string;
  /** Confiança simulada (0..1). */
  confidence: number;
  flags?: SegmentFlag[];
};

/** Roteiro: planejamento de uma proposta comercial com três vozes. */
export const FIXTURE_SCRIPT: readonly FixtureLine[] = [
  {
    speaker: "0",
    text: "Bom dia, pessoal. Obrigada por entrarem. Hoje a ideia é fechar o plano da proposta comercial para o cliente.",
    confidence: 0.96,
  },
  {
    speaker: "1",
    text: "Bom dia. Eu revisei a última versão ontem e acho que a estrutura está boa, mas os prazos ainda estão apertados.",
    confidence: 0.94,
  },
  {
    speaker: "2",
    text: "Concordo. E o orçamento ficou em R$ 12 mil, que é um pouco acima do que eles sinalizaram na primeira conversa.",
    confidence: 0.93,
  },
  {
    speaker: "0",
    text: "Será que a gente consegue justificar esse valor com o escopo que está no documento?",
    confidence: 0.95,
  },
  {
    speaker: "2",
    text: "Acho que sim, se a gente detalhar melhor as etapas de implantação e o suporte nos primeiros três meses.",
    confidence: 0.92,
  },
  {
    speaker: "1",
    text: "Tem um risco aí: se o cliente pedir desconto grande, a margem fica muito baixa e o projeto pode dar prejuízo.",
    confidence: 0.93,
  },
  {
    speaker: "0",
    text: "Bem lembrado. Vamos deixar claro o que é opcional para ter espaço de negociação.",
    confidence: 0.95,
  },
  { speaker: "2", text: "[Trecho inaudível]", confidence: 0.2, flags: ["inaudible"] },
  { speaker: "1", text: "Desculpa, cortou aqui. Você pode repetir a parte do suporte?", confidence: 0.9 },
  {
    speaker: "2",
    text: "Claro. Eu disse que o suporte pode entrar como um pacote separado, com preço mensal.",
    confidence: 0.94,
  },
  {
    speaker: "0",
    text: "Gostei. Então fica decidido: vamos revisar a proposta comercial e separar o suporte como pacote opcional.",
    confidence: 0.96,
  },
  { speaker: "1", text: "Combinado. Eu vou enviar o contrato até sexta-feira, já com essa mudança.", confidence: 0.95 },
  {
    speaker: "2",
    text: "Alguém precisa revisar o orçamento final antes de mandar, porque os valores mudaram bastante.",
    confidence: 0.92,
  },
  {
    speaker: "0",
    text: "Verdade. Outra coisa que ainda não sabemos: o cliente vai querer assinar com a matriz ou com a filial de Campinas?",
    confidence: 0.94,
  },
  {
    speaker: "1",
    text: "Não sei, eles não responderam ainda. Talvez o jurídico deles prefira a matriz por causa dos impostos.",
    confidence: 0.55,
  },
  {
    speaker: "2",
    text: "Vale perguntar isso na próxima reunião, senão o contrato pode sair com os dados errados.",
    confidence: 0.93,
  },
  {
    speaker: "0",
    text: "Perfeito. Acho que cobrimos tudo por hoje. Obrigada, pessoal, até a próxima.",
    confidence: 0.96,
  },
];

/** Texto corrido do roteiro (útil como referência em testes). */
export const FIXTURE_TEXT = FIXTURE_SCRIPT.map((l) => l.text).join(" ");

/** Espaço entre falas, em fração da duração total. */
const GAP_FRACTION = 0.01;

/**
 * Gera os segmentos do roteiro espalhados por `durationSeconds`
 * proporcionalmente ao número de palavras de cada fala, respeitando a duração real do áudio.
 */
export function buildFixtureSegments(durationSeconds: number = FIXTURE_DEFAULT_DURATION_SECONDS): TranscriptSegment[] {
  const total =
    Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : FIXTURE_DEFAULT_DURATION_SECONDS;
  const gap = total * GAP_FRACTION;
  const speakingTime = total - gap * (FIXTURE_SCRIPT.length + 1);
  const wordCounts = FIXTURE_SCRIPT.map((l) => l.text.split(/\s+/).length);
  const totalWords = wordCounts.reduce((a, b) => a + b, 0);
  const round = (n: number) => Math.round(n * 1000) / 1000;

  let cursor = gap;
  return FIXTURE_SCRIPT.map((line, i) => {
    const length = (speakingTime * wordCounts[i]) / totalWords;
    const start = cursor;
    const end = cursor + length;
    cursor = end + gap;
    const tokens = line.text.split(/\s+/);
    const step = length / tokens.length;
    const flags = new Set<SegmentFlag>(line.flags ?? []);
    if (line.confidence < NORMALIZE_DEFAULTS.reviewBelowConfidence && !flags.has("inaudible")) flags.add("review");
    return {
      start: round(start),
      end: round(end),
      speaker: line.speaker,
      text: line.text,
      confidence: line.confidence,
      flags: [...flags],
      words: tokens.map((text, w) => ({
        text,
        start: round(start + step * w),
        end: round(start + step * (w + 1)),
        confidence: line.confidence,
        speaker: line.speaker,
      })),
    };
  });
}

export type FixtureOptions = {
  /** Duração padrão quando o pedido não informa `durationSeconds`. */
  durationSeconds?: number;
};

export function createFixtureProvider(options: FixtureOptions = {}): TranscriptionProvider {
  return {
    id: "fixture",
    model: FIXTURE_MODEL,
    usdPerHour: 0,
    async transcribe(input: TranscribeInput): Promise<NormalizedTranscript> {
      input.signal?.throwIfAborted();
      const requestedDuration = input.durationSeconds ?? options.durationSeconds ?? FIXTURE_DEFAULT_DURATION_SECONDS;
      const duration =
        Number.isFinite(requestedDuration) && requestedDuration > 0
          ? requestedDuration
          : FIXTURE_DEFAULT_DURATION_SECONDS;
      const segments = buildFixtureSegments(duration);
      return {
        provider: "fixture",
        model: FIXTURE_MODEL,
        language: "pt-BR",
        durationSeconds: duration,
        confidence: weightedConfidence(segments),
        segments,
        isTest: true,
        requestId: null,
      };
    },
  };
}
