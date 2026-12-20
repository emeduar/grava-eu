import { resolveRelativeDate } from "@/lib/dates/relative";
import { speakerLabels } from "./prompt";
import { normalizeText } from "./sanitize";
import { meetingAnalysisSchema, type AnalysisInput, type AnalysisTask, type MeetingAnalysis } from "./schema";
import type { LlmProvider } from "./provider";
import type { Idea, IdeasAnalysis } from "./ideas";

/**
 * SOMENTE PARA TESTES E DEMONSTRAÇÕES (isTest: true). Não usa IA: monta uma
 * análise determinística com regras simples de palavras-chave sobre as falas
 * (texto extraído, nunca inventado). Só é ativado com AI_PROVIDER=fixture e
 * ALLOW_TEST_PROVIDERS=1. O resultado passa por sanitizeAnalysis sem mudanças.
 */

export const FIXTURE_MODEL = "fixture-v1";

export function createFixtureProvider(): LlmProvider {
  return {
    id: "fixture",
    model: FIXTURE_MODEL,
    isTest: true,
    async generateAnalysis(input, opts) {
      opts?.signal?.throwIfAborted();
      return { analysis: buildFixtureAnalysis(input), usage: null, requestId: null };
    },
    async generateIdeas(input, opts) {
      opts?.signal?.throwIfAborted();
      return { analysis: buildFixtureIdeas(input), usage: null, requestId: null };
    },
  };
}

type Sentence = { segmentId: string; speakerId: string | null; text: string; index: number };

const DECISION_RE =
  /\b(fica decidido|ficou decidido|decidimos|est[aá] decidido|fica combinado|ficou combinado|aprovad[oa]s?)\b/i;
const SUGGESTION_RE = /\b(sugiro|sugest[aã]o|que tal|poder[ií]amos|pod[ií]amos|talvez)\b/i;
const OWNED_TASK_RE = /\b(?:eu\s+)?vou\s+([^.!?]+)/i;
const UNOWNED_TASK_RE =
  /\b(?:algu[eé]m|a gente|n[oó]s)\s+precisa(?:mos)?\s+([^.!?]+)|(?<!n[aã]o\s)\bprecisamos\s+([^.!?]+)/i;
const MONEY_RE = /R\$\s?\d[\d.,]*(?:\s?(?:mil|milh[aã]o|milh[oõ]es|bilh[aã]o|bilh[oõ]es))?/gi;
const RISK_RE = /\b(risco|riscos|preocupa|preocupado|preocupada|preocupa[cç][aã]o)\b/i;
const OPPORTUNITY_RE = /\boportunidade/i;
const NEXT_MEETING_RE = /\bpr[oó]xima reuni[aã]o\b/i;
const NO_ANSWER_RE =
  /\b(n[aã]o sei|ningu[eé]m sabe|ainda n[aã]o (sabemos|sei)|a definir|vamos ver|depois (a gente )?v[eê])/i;

const STOPWORDS = new Set(
  (
    "a o e é de da do das dos em no na nos nas um uma uns umas para pra por com sem que se não nao mais mas como " +
    "eu tu ele ela nós nos vocês voce você eles elas isso isto esse essa este esta aquele aquela ao aos à às " +
    "então entao vamos vou vai foi ser ter tem está esta estou estão ficou fica precisa alguém alguem " +
    "sobre também tambem muito pouco já ja ainda até ate quando onde qual quem porque porquê aqui ali lá la " +
    "bom boa sim ok tá ta né ne gente coisa coisas acho fazer feito pode podemos"
  ).split(" "),
);

function splitSentences(input: AnalysisInput): Sentence[] {
  const out: Sentence[] = [];
  for (const seg of input.segments) {
    const parts = seg.text
      .replace(/\s+/g, " ")
      .trim()
      .split(/(?<=[.!?])\s+/)
      .map((p) => p.trim())
      .filter(Boolean);
    for (const text of parts) out.push({ segmentId: seg.id, speakerId: seg.speakerId, text, index: out.length });
  }
  return out;
}

const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const stripEnd = (s: string) => s.replace(/[\s.,;:!?]+$/, "").trim();
const shorten = (s: string, max = 70) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

function dedupeBy<T>(list: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  return list.filter((item) => {
    const k = normalizeText(key(item));
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Separa "enviar o contrato até sexta-feira" em ação + prazo dito. */
function splitDeadline(action: string): { action: string; prazo: string | null } {
  const m = /^(.*?)\s+(at[eé]\s+.+)$/i.exec(action);
  if (!m) return { action: stripEnd(action), prazo: null };
  return { action: stripEnd(m[1]), prazo: stripEnd(m[2]) };
}

export function buildFixtureAnalysis(input: AnalysisInput): MeetingAnalysis {
  const labels = speakerLabels(input);
  const nameOf = (speakerId: string | null) => (speakerId ? (labels.get(speakerId)?.label ?? null) : null);
  const sentences = splitSentences(input);

  const decisoes: MeetingAnalysis["decisoes"] = [];
  const tarefas: AnalysisTask[] = [];
  const compromissos: MeetingAnalysis["compromissos"] = [];
  const valores: MeetingAnalysis["valores_financeiros"] = [];
  const riscos: MeetingAnalysis["riscos"] = [];
  const oportunidades: MeetingAnalysis["oportunidades"] = [];
  const perguntas: MeetingAnalysis["perguntas_sem_resposta"] = [];
  const incompletas: MeetingAnalysis["informacoes_incompletas"] = [];
  const pendencias: MeetingAnalysis["pendencias"] = [];
  let proximaReuniao: MeetingAnalysis["proxima_reuniao"] = { sugestao: null, data_texto: null, evidencias: [] };

  const makeTask = (action: string, s: Sentence, owner: string | null): AnalysisTask => {
    const { action: what, prazo } = splitDeadline(action);
    return {
      titulo: capitalize(shorten(what)),
      descricao: null,
      responsavel: owner,
      responsavel_speaker: owner ? s.speakerId : null,
      prazo_texto: prazo,
      prazo_data: prazo ? resolveRelativeDate(prazo, input.meetingStartedAt, input.timeZone) : null,
      prioridade: null,
      evidencias: [s.segmentId],
    };
  };

  for (const s of sentences) {
    const ev = [s.segmentId];
    const isDecision = DECISION_RE.test(s.text);
    if (isDecision) {
      const after = s.text.includes(":") ? s.text.slice(s.text.indexOf(":") + 1) : s.text;
      decisoes.push({ descricao: capitalize(stripEnd(after.trim())), tipo: "decisao", evidencias: ev });
    } else if (SUGGESTION_RE.test(s.text)) {
      decisoes.push({ descricao: capitalize(stripEnd(s.text)), tipo: "sugestao", evidencias: ev });
    }

    const owned = !isDecision ? OWNED_TASK_RE.exec(s.text) : null;
    const unowned = !isDecision && !owned ? UNOWNED_TASK_RE.exec(s.text) : null;
    if (owned) {
      const owner = nameOf(s.speakerId);
      const task = makeTask(owned[1], s, owner);
      tarefas.push(task);
      compromissos.push({ descricao: capitalize(stripEnd(s.text)), pessoa: owner, evidencias: ev });
    } else if (unowned) {
      const task = makeTask(unowned[1] ?? unowned[2], s, null);
      tarefas.push(task);
      pendencias.push({ descricao: task.titulo, evidencias: ev });
      incompletas.push({ descricao: `Responsável não definido: ${task.titulo}`, evidencias: ev });
    }

    for (const m of s.text.matchAll(MONEY_RE)) {
      valores.push({ valor: stripEnd(m[0]), contexto: capitalize(stripEnd(s.text)), evidencias: ev });
    }
    if (RISK_RE.test(s.text)) riscos.push({ descricao: capitalize(stripEnd(s.text)), evidencias: ev });
    if (OPPORTUNITY_RE.test(s.text)) oportunidades.push({ descricao: capitalize(stripEnd(s.text)), evidencias: ev });

    if (s.text.endsWith("?")) {
      const next = sentences.find((n) => n.index > s.index && n.segmentId !== s.segmentId);
      const unanswered = !next || next.speakerId === s.speakerId || NO_ANSWER_RE.test(next.text);
      if (unanswered) {
        const evidencias = next && NO_ANSWER_RE.test(next.text) ? [s.segmentId, next.segmentId] : ev;
        perguntas.push({ descricao: s.text, evidencias });
      }
    }

    if (NEXT_MEETING_RE.test(s.text) && !proximaReuniao.sugestao) {
      proximaReuniao = { sugestao: capitalize(stripEnd(s.text)), data_texto: null, evidencias: ev };
    }
  }

  for (const t of tarefas) {
    if (t.prazo_texto && !t.prazo_data) {
      incompletas.push({ descricao: `Prazo sem data exata: ${t.titulo} (${t.prazo_texto})`, evidencias: t.evidencias });
    }
  }

  const decided = decisoes.filter((d) => d.tipo === "decisao");
  const principais: MeetingAnalysis["principais_assuntos"] = dedupeBy(
    decided.length
      ? decided.map((d) => ({ titulo: shorten(d.descricao, 60), descricao: d.descricao, evidencias: d.evidencias }))
      : sentences.slice(0, 1).map((s) => ({
          titulo: shorten(stripEnd(s.text), 60),
          descricao: capitalize(stripEnd(s.text)),
          evidencias: [s.segmentId],
        })),
    (a) => a.titulo,
  );

  const speakersWhoSpoke = new Set(input.segments.map((s) => s.speakerId).filter(Boolean));
  const first = sentences[0]?.text ?? "";
  const resumoRapido = sentences.length
    ? `Conversa de teste com ${speakersWhoSpoke.size || 1} voz(es). Primeira fala: "${shorten(first, 120)}"`
    : "Conversa de teste sem falas transcritas.";
  const keySentences = sentences.filter(
    (s) => DECISION_RE.test(s.text) || OWNED_TASK_RE.test(s.text) || MONEY_RE.test(s.text),
  );
  MONEY_RE.lastIndex = 0;
  const resumoExecutivo = (keySentences.length ? keySentences : sentences.slice(0, 3)).map((s) => s.text).join(" ");
  const resumoDetalhado = input.segments
    .slice(0, 60)
    .map((seg) => `${nameOf(seg.speakerId) ?? "Voz não identificada"}: ${seg.text.replace(/\s+/g, " ").trim()}`)
    .join("\n\n");

  const lista = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join("\n") : "- Nenhum item.");
  const corpo = [
    "Olá,",
    "",
    `Segue o resumo da reunião "${input.meetingTitle}" (DOCUMENTO DE TESTE).`,
    "",
    "Decisões:",
    lista(decided.map((d) => d.descricao)),
    "",
    "Tarefas (aguardando confirmação):",
    lista(tarefas.map((t) => `${t.titulo} — ${t.responsavel ?? "responsável não definido"}`)),
  ].join("\n");

  const freq = new Map<string, number>();
  for (const s of sentences) {
    for (const w of s.text.toLowerCase().match(/\p{L}{5,}/gu) ?? []) {
      if (!STOPWORDS.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }
  const palavras = [...freq.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([w]) => w);

  const analysis: MeetingAnalysis = {
    titulo: `[Teste] ${input.meetingTitle}`.trim(),
    resumo_rapido: resumoRapido,
    resumo_executivo: resumoExecutivo || resumoRapido,
    resumo_detalhado: resumoDetalhado || resumoRapido,
    principais_assuntos: principais,
    decisoes,
    pendencias,
    tarefas,
    riscos,
    oportunidades,
    perguntas_sem_resposta: perguntas,
    proximos_passos: tarefas.map((t) => ({ descricao: t.titulo, evidencias: t.evidencias })),
    compromissos,
    valores_financeiros: valores,
    contradicoes: [],
    informacoes_incompletas: incompletas,
    rascunho_email: { assunto: `[Teste] Resumo: ${input.meetingTitle}`.trim(), corpo },
    proxima_reuniao: proximaReuniao,
    palavras_chave: dedupeBy(palavras, (w) => w).slice(0, 6),
    categorias: ["Teste"],
    etiquetas: ["teste"],
    ata: {
      objetivo: null,
      pauta: dedupeBy(
        principais.map((p) => p.titulo),
        (t) => t,
      ),
      local_plataforma: null,
      deliberacoes: decided.map((d) => ({ descricao: d.descricao, evidencias: d.evidencias })),
      encerramento: null,
    },
    plano_5w2h: tarefas.map((t) => ({
      what: t.titulo,
      why: null,
      where: null,
      when: t.prazo_texto,
      who: t.responsavel,
      how: null,
      how_much: null,
      evidencias: t.evidencias,
    })),
  };
  return meetingAnalysisSchema.parse(analysis);
}

const IDEA_NEXT_STEP_RE = /\b(?:eu\s+)?(?:vou|preciso|tenho que)\s+([^.!?]+)/i;
const IDEA_THEMES: [RegExp, string][] = [
  [/\b(cliente|venda|vender|neg[oó]cio|empresa|produto|app|aplicativo|pre[cç]o)/i, "Negócio"],
  [/\b(livro|cap[ií]tulo|hist[oó]ria|personagem|escrever)/i, "Escrita"],
  [/\b(casa|fam[ií]lia|filh[oa]s?|viagem|f[eé]rias)/i, "Pessoal"],
  [/\b(sa[uú]de|academia|treino|dormir|comer)/i, "Saúde"],
];

/** Ideias de TESTE: cada frase com conteúdo vira uma ideia (texto extraído, nunca inventado). */
export function buildFixtureIdeas(input: AnalysisInput): IdeasAnalysis {
  const ideias: Idea[] = [];
  for (const seg of input.segments) {
    for (const raw of seg.text.split(/(?<=[.!?])\s+/)) {
      const text = raw.trim();
      if (text.split(/\s+/).length < 4) continue;
      const words = text.replace(/[.!?]+$/, "").split(/\s+/);
      const next = text.match(IDEA_NEXT_STEP_RE);
      ideias.push({
        titulo: words.slice(0, 6).join(" ") + (words.length > 6 ? "…" : ""),
        descricao: text,
        tema: IDEA_THEMES.find(([re]) => re.test(text))?.[1] ?? "Geral",
        proximo_passo: next ? next[1].trim() : null,
        evidencias: [seg.id],
      });
    }
  }
  const temas = [...new Set(ideias.map((i) => i.tema))];
  return {
    titulo: input.meetingTitle && !/^Grava[cç][aã]o/.test(input.meetingTitle) ? input.meetingTitle : "Ideias gravadas",
    resumo: ideias.length
      ? `${ideias.length} ${ideias.length === 1 ? "ideia registrada" : "ideias registradas"} (dados de teste).`
      : "Nenhuma ideia encontrada (dados de teste).",
    ideias,
    temas,
  };
}
