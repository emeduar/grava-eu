import { z } from "zod";

/**
 * Resposta estruturada da IA (spec 11 e 11.2). Validada com Zod e enviada ao
 * modelo como JSON Schema estrito: todos os campos são obrigatórios e o que não
 * foi dito na conversa vem como null ("Não definido") ou lista vazia.
 *
 * Evidências: lista de ids de trechos da transcrição ("s12"), que o app liga
 * ao texto e ao momento do áudio (spec 11.1 "vincular aos trechos originais").
 */

const evidencias = z
  .array(z.string())
  .describe('Ids dos trechos da transcrição que comprovam o item, ex.: ["s12", "s13"]. Nunca invente ids.');

const itemComEvidencia = z.strictObject({
  descricao: z.string(),
  evidencias,
});

export const PRIORIDADES = ["baixa", "media", "alta", "urgente"] as const;

export const tarefaSchema = z.strictObject({
  titulo: z.string().describe("Verbo no infinitivo, curto. Ex.: Enviar contrato"),
  descricao: z.string().nullable(),
  responsavel: z
    .string()
    .nullable()
    .describe("Nome exatamente como aparece na transcrição/lista de participantes. null se ninguém assumiu."),
  responsavel_speaker: z
    .string()
    .nullable()
    .describe('Id da voz de quem assumiu a tarefa (ex.: "v2"), se foi a própria pessoa que falou. Senão null.'),
  prazo_texto: z.string().nullable().describe('Prazo exatamente como foi dito ("até sexta-feira"). null se não houve.'),
  prazo_data: z
    .string()
    .nullable()
    .describe("Data AAAA-MM-DD calculada a partir da data da reunião. null se não houve prazo."),
  prioridade: z.enum(PRIORIDADES).nullable(),
  evidencias,
});

export const meetingAnalysisSchema = z.strictObject({
  titulo: z.string().describe("Título curto e específico da conversa"),
  resumo_rapido: z.string().describe("1 a 2 frases"),
  resumo_executivo: z.string().describe("1 parágrafo para quem não participou"),
  resumo_detalhado: z.string().describe("Vários parágrafos, em ordem cronológica"),
  principais_assuntos: z.array(z.strictObject({ titulo: z.string(), descricao: z.string(), evidencias })),
  decisoes: z.array(
    z.strictObject({
      descricao: z.string(),
      tipo: z.enum(["decisao", "sugestao"]).describe("decisao = foi acordado; sugestao = só foi proposto"),
      evidencias,
    }),
  ),
  pendencias: z.array(itemComEvidencia),
  tarefas: z.array(tarefaSchema),
  riscos: z.array(itemComEvidencia),
  oportunidades: z.array(itemComEvidencia),
  perguntas_sem_resposta: z.array(itemComEvidencia),
  proximos_passos: z.array(itemComEvidencia),
  compromissos: z.array(z.strictObject({ descricao: z.string(), pessoa: z.string().nullable(), evidencias })),
  valores_financeiros: z.array(
    z.strictObject({
      valor: z.string().describe('Exatamente como foi dito, ex.: "R$ 12 mil"'),
      contexto: z.string(),
      evidencias,
    }),
  ),
  contradicoes: z.array(itemComEvidencia).describe("Falas que se contradizem"),
  informacoes_incompletas: z.array(itemComEvidencia).describe("O que ficou sem definição e precisa de confirmação"),
  rascunho_email: z.strictObject({ assunto: z.string(), corpo: z.string() }),
  proxima_reuniao: z.strictObject({
    sugestao: z.string().nullable(),
    data_texto: z.string().nullable(),
    evidencias,
  }),
  palavras_chave: z.array(z.string()),
  categorias: z.array(z.string()),
  etiquetas: z.array(z.string()),
  ata: z.strictObject({
    objetivo: z.string().nullable(),
    pauta: z.array(z.string()),
    local_plataforma: z.string().nullable(),
    deliberacoes: z.array(itemComEvidencia),
    encerramento: z.string().nullable(),
  }),
  plano_5w2h: z.array(
    z.strictObject({
      what: z.string().nullable(),
      why: z.string().nullable(),
      where: z.string().nullable(),
      when: z.string().nullable(),
      who: z.string().nullable(),
      how: z.string().nullable(),
      how_much: z.string().nullable(),
      evidencias,
    }),
  ),
});

export type MeetingAnalysis = z.infer<typeof meetingAnalysisSchema>;
export type AnalysisTask = z.infer<typeof tarefaSchema>;

/** Modelos de ata (spec 12.1). */
export const MINUTES_TEMPLATES = {
  formal: "Ata formal",
  executiva: "Ata executiva",
  simplificada: "Ata simplificada",
  administrativa: "Ata administrativa",
  comercial: "Ata comercial",
  diretoria: "Ata de diretoria",
  assembleia: "Ata de assembleia",
  condominio: "Ata de condomínio",
  projetos: "Ata de acompanhamento de projetos",
  personalizado: "Modelo personalizado",
} as const;
export type MinutesTemplate = keyof typeof MINUTES_TEMPLATES;

/** Texto padrão para o que não foi dito na conversa (spec 11.1). */
export const NAO_DEFINIDO = "Não definido";

/** Entrada da análise: transcrição já com nomes/ids das vozes. */
export type AnalysisSpeaker = { id: string; name: string; isIdentified: boolean };
export type AnalysisSegment = { id: string; start: number; end: number; speakerId: string | null; text: string };
export type AnalysisInput = {
  meetingTitle: string;
  /** Instante de início da reunião (ISO, UTC) — base para "sexta-feira", "amanhã"... */
  meetingStartedAt: string;
  timeZone: string; // ex.: "America/Sao_Paulo"
  durationSeconds: number | null;
  template: MinutesTemplate;
  speakers: AnalysisSpeaker[];
  segments: AnalysisSegment[];
  /** Notas do usuário (preservar — spec 11.1). */
  userNotes: { offsetSeconds: number; body: string }[];
  /** Instruções do modelo personalizado, se houver. */
  customInstructions?: string | null;
};
