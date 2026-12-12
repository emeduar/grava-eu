/**
 * Camada de abstração de transcrição (spec 7). O app só conhece estes tipos;
 * cada provedor (Deepgram, AssemblyAI, ...) converte a sua resposta para cá.
 */

export type TranscriptionProviderId = "deepgram" | "assemblyai" | "fixture";

/** Marcações de trechos problemáticos (spec 7): nunca inventar palavras. */
export type SegmentFlag = "inaudible" | "overlap" | "review";

export type TranscriptWord = {
  text: string;
  start: number; // segundos
  end: number;
  confidence: number | null; // 0..1
  speaker: string | null;
};

export type TranscriptSegment = {
  start: number; // segundos desde o início do áudio
  end: number;
  /** Rótulo bruto do provedor para a voz ("0", "A"...). null = sem diarização. */
  speaker: string | null;
  text: string;
  confidence: number | null; // 0..1
  flags: SegmentFlag[];
  words?: TranscriptWord[];
};

export type NormalizedTranscript = {
  provider: TranscriptionProviderId;
  model: string;
  /** Idioma detectado (BCP-47, ex.: "pt-BR" ou "pt"). */
  language: string | null;
  durationSeconds: number | null;
  /** Confiança média 0..1, quando o provedor informa. */
  confidence: number | null;
  segments: TranscriptSegment[];
  /** true SOMENTE para o provedor de teste (fixture): o app mostra aviso de "dados de teste". */
  isTest: boolean;
  requestId: string | null;
};

export type TranscribeInput = {
  /** URL temporária (assinada) do áudio já preparado (M4A mono). */
  audioUrl: string;
  /** Idioma esperado, ex.: "pt-BR". */
  language: string;
  /** Dicionário personalizado: nomes de empresas, termos técnicos (spec 7). */
  vocabulary?: string[];
  /** Número de pessoas esperado, se o usuário informou. */
  expectedSpeakers?: number | null;
  durationSeconds?: number | null;
  signal?: AbortSignal;
};

export interface TranscriptionProvider {
  id: TranscriptionProviderId;
  /** Modelo usado (ex.: "nova-3"). */
  model: string;
  /** Preço de referência em US$ por hora de áudio (para docs/COSTS.md e comparação). */
  usdPerHour: number | null;
  transcribe(input: TranscribeInput): Promise<NormalizedTranscript>;
}
