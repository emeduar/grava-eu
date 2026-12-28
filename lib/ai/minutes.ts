import {
  formatClockBr,
  formatDateBr,
  formatDurationPt,
  formatOffset,
  parseIsoDate,
  toLocalDateTime,
  type LocalDateTime,
} from "@/lib/dates/local";
import { NAO_DEFINIDO, type MeetingAnalysis, type MinutesTemplate } from "./schema";

/**
 * Ata e resumo em Markdown (spec 12.3). Funções puras: recebem a análise já
 * conferida (sanitizeAnalysis) e os dados da reunião vindos do banco.
 * O que não foi dito aparece como "Não definido" — nada é completado aqui.
 * O Markdown gerado é o mesmo que lib/export converte em PDF/DOCX
 * (a seção "Assinaturas" usa linha "____" + nome, que o exportador reconhece).
 */

export type MinutesParticipant = {
  name: string;
  company?: string | null;
  role?: string | null;
  isIdentified: boolean;
};

/** Tarefa já revisada pelo usuário (tem prioridade sobre as tarefas sugeridas pela IA). */
export type MinutesTask = { titulo: string; responsavel: string | null; prazo: string | null };

export type MinutesContext = {
  /** Número da ata, ex.: "001/2026" (ver nextMinutesNumber). */
  number: string;
  template: MinutesTemplate;
  organizationName: string | null;
  meetingTitle: string;
  startedAtIso: string | null;
  durationSeconds: number | null;
  /** Fuso da reunião (IANA), ex.: "America/Sao_Paulo". Datas e horas saem nesse fuso. */
  timeZone: string;
  participants: MinutesParticipant[];
  /** Se informado, substitui as tarefas sugeridas pela IA no plano de ação. */
  tasks?: MinutesTask[];
  /** Notas do usuário (preservadas como foram escritas — spec 11.1). */
  userNotes?: { offsetSeconds: number; body: string }[];
  /** true quando a análise veio do provedor de teste: a ata leva um aviso. */
  isTest: boolean;
};

export type SummaryContext = Pick<MinutesContext, "timeZone" | "isTest"> &
  Partial<Pick<MinutesContext, "meetingTitle" | "startedAtIso" | "durationSeconds" | "userNotes">>;

export const TEST_DOCUMENT_WARNING =
  "> ⚠️ Documento de TESTE gerado sem serviço real de IA. Não use como ata verdadeira.";

const SIGNATURE_LINE = "______________________________";
const PROVISIONAL_RE = /^Participante \d+$/;

// ---------------------------------------------------------------------------
// Número da ata

/**
 * Próximo número sequencial da ata no ano: "001/2026" → "002/2026".
 * Ano diferente (ou número anterior ausente/inválido) recomeça em "001/<ano>".
 */
export function nextMinutesNumber(lastNumber: string | null, year: number): string {
  const m = /^\s*(\d+)\s*\/\s*(\d{4})\s*$/.exec(lastNumber ?? "");
  const next = m && Number(m[2]) === year ? Number(m[1]) + 1 : 1;
  return `${String(next).padStart(3, "0")}/${year}`;
}

// ---------------------------------------------------------------------------
// Utilitários de Markdown

/** Texto de uma linha, com caracteres de Markdown escapados. */
function inline(text: string | null | undefined): string {
  const value = (text ?? "").replace(/\s+/g, " ").trim();
  return value
    .replace(/([\\`*_[\]<>|~])/g, "\\$1")
    .replace(/^([#+-])(\s)/, "\\$1$2")
    .replace(/^(\d+)([.)])(\s)/, "$1\\$2$3");
}

/** Valor de uma linha ou "Não definido". */
function orNd(text: string | null | undefined): string {
  return text && text.trim() ? inline(text) : NAO_DEFINIDO;
}

/** Texto com parágrafos (linhas em branco) preservados. */
function paragraphs(text: string | null | undefined): string {
  const parts = (text ?? "")
    .split(/\n\s*\n/)
    .map((p) => inline(p))
    .filter(Boolean);
  return parts.length ? parts.join("\n\n") : NAO_DEFINIDO;
}

function bullets(items: string[], empty: string): string {
  const list = items.map((i) => inline(i)).filter(Boolean);
  return list.length ? list.map((i) => `- ${i}`).join("\n") : empty;
}

/** Linhas "**Rótulo:** valor" no mesmo parágrafo, cada uma na sua linha. */
function labeled(lines: [string, string][]): string {
  return lines.map(([label, value]) => `**${label}:** ${value}`).join("  \n");
}

function table(header: string[], rows: string[][]): string {
  const cell = (c: string) => c || NAO_DEFINIDO;
  return [
    `| ${header.join(" | ")} |`,
    `|${header.map(() => "---").join("|")}|`,
    ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`),
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Datas

type MeetingTimes = { start: LocalDateTime | null; end: LocalDateTime | null; duration: string | null };

function meetingTimes(
  startedAtIso: string | null | undefined,
  durationSeconds: number | null | undefined,
  tz: string,
): MeetingTimes {
  const start = startedAtIso ? toLocalDateTime(startedAtIso, tz) : null;
  const duration = formatDurationPt(durationSeconds);
  let end: LocalDateTime | null = null;
  if (start && startedAtIso && durationSeconds != null && Number.isFinite(durationSeconds) && durationSeconds >= 0) {
    end = toLocalDateTime(new Date(new Date(startedAtIso).getTime() + durationSeconds * 1000).toISOString(), tz);
  }
  return { start, end, duration };
}

/** "2026-12-18" → "18/12/2026"; outro texto fica como está; vazio → "Não definido". */
function formatDeadline(isoDate: string | null | undefined, text: string | null | undefined): string {
  const date = parseIsoDate(isoDate ?? null);
  if (date) return formatDateBr(date);
  const fromText = parseIsoDate(text?.trim() ?? null);
  if (fromText) return formatDateBr(fromText);
  return orNd(text);
}

// ---------------------------------------------------------------------------
// Participantes

function participantLabels(participants: MinutesParticipant[]): { label: string; participant: MinutesParticipant }[] {
  let n = 0;
  return participants.map((p) => {
    const name = p.name.trim();
    if (p.isIdentified && name) {
      const details = [p.company, p.role].map((d) => d?.trim()).filter(Boolean) as string[];
      return { label: details.length ? `${name} (${details.join(", ")})` : name, participant: p };
    }
    n++;
    const provisional = PROVISIONAL_RE.test(name) ? name : `Participante ${n}`;
    return { label: `${provisional} (não identificado)`, participant: p };
  });
}

function signatures(participants: MinutesParticipant[]): string {
  const signers = participants.filter((p) => p.isIdentified && p.name.trim());
  if (!signers.length) return `${SIGNATURE_LINE}\n\n${SIGNATURE_LINE}`;
  return signers
    .map((p) => {
      const details = [p.role, p.company].map((d) => d?.trim()).filter(Boolean) as string[];
      return [SIGNATURE_LINE, inline(p.name), ...details.map((d) => inline(d))].join("\n");
    })
    .join("\n\n");
}

// ---------------------------------------------------------------------------
// Blocos de conteúdo

type Item = { descricao: string };

function decisionsBlock(analysis: MeetingAnalysis, voting: boolean): string {
  const seen = new Set<string>();
  const normalize = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR")
      .replace(/[^a-z0-9 ]/g, " ")
      .split(/\s+/)
      .filter((word) => word.length > 2 && !DECISION_STOP_WORDS.has(word));
  const isDuplicate = (text: string, previous: string[]) => {
    const words = new Set(normalize(text));
    if (!words.size) return false;
    return previous.some((prior) => {
      const other = new Set(normalize(prior));
      if (!other.size) return false;
      const shared = [...words].filter((word) => other.has(word)).length;
      return shared / Math.min(words.size, other.size) >= 0.8;
    });
  };
  const decided: string[] = [];
  for (const d of [...analysis.decisoes.filter((x) => x.tipo === "decisao"), ...analysis.ata.deliberacoes]) {
    const k = d.descricao.toLowerCase().replace(/\s+/g, " ").trim();
    if (!k || seen.has(k) || isDuplicate(d.descricao, decided)) continue;
    seen.add(k);
    decided.push(d.descricao);
  }
  const suggestions = analysis.decisoes.filter((d) => d.tipo === "sugestao").map((d) => d.descricao);
  const parts = [
    bullets(
      decided,
      voting ? "Nenhuma votação ou deliberação registrada na conversa." : "Nenhuma deliberação registrada na conversa.",
    ),
  ];
  if (suggestions.length) {
    parts.push(`**${voting ? "Propostas (não votadas)" : "Sugestões (não deliberadas)"}**`, bullets(suggestions, ""));
  }
  return parts.join("\n\n");
}

const DECISION_STOP_WORDS = new Set([
  "a", "as", "ao", "aos", "com", "da", "das", "de", "do", "dos", "e", "em", "na", "nas", "no", "nos",
  "o", "os", "para", "pela", "pelas", "pelo", "pelos", "por", "um", "uma", "uns", "umas",
]);

function actionPlanBlock(analysis: MeetingAnalysis, tasks: MinutesTask[] | undefined): string {
  const rows = tasks
    ? tasks.map((t) => [inline(t.titulo), orNd(t.responsavel), formatDeadline(null, t.prazo)])
    : analysis.tarefas.map((t) => [inline(t.titulo), orNd(t.responsavel), formatDeadline(t.prazo_data, t.prazo_texto)]);
  if (!rows.length) return "Nenhuma tarefa registrada na conversa.";
  return table(["Atividade", "Responsável", "Prazo"], rows);
}

function pendingBlock(analysis: MeetingAnalysis): string {
  const parts = [
    bullets(
      analysis.pendencias.map((p) => p.descricao),
      "Nenhuma pendência registrada na conversa.",
    ),
  ];
  const sub = (title: string, items: Item[]) => {
    if (items.length)
      parts.push(
        `**${title}**`,
        bullets(
          items.map((i) => i.descricao),
          "",
        ),
      );
  };
  sub("Perguntas sem resposta", analysis.perguntas_sem_resposta);
  sub("Informações incompletas (confirmar)", analysis.informacoes_incompletas);
  sub("Contradições", analysis.contradicoes);
  return parts.join("\n\n");
}

function nextMeetingBlock(analysis: MeetingAnalysis): string {
  const { sugestao, data_texto } = analysis.proxima_reuniao;
  if (!sugestao && !data_texto) return NAO_DEFINIDO;
  return labeled([
    ["Data", orNd(data_texto)],
    ["Observação", orNd(sugestao)],
  ]);
}

function subjectsBlock(analysis: MeetingAnalysis, empty: string): string {
  const items = analysis.principais_assuntos.filter((a) => a.titulo || a.descricao);
  if (!items.length) return empty;
  // Título que só repete o começo da descrição (ex.: "Revisar a proposta…") não é mostrado.
  const redundant = (titulo: string, descricao: string) =>
    !titulo || descricao.toLowerCase().startsWith(titulo.replace(/…$/, "").trim().toLowerCase());
  return items
    .map((a) =>
      a.descricao && !redundant(a.titulo, a.descricao)
        ? `- **${inline(a.titulo)}:** ${inline(a.descricao)}`
        : `- ${inline(a.descricao || a.titulo)}`,
    )
    .join("\n");
}

function notesBlock(notes: MinutesContext["userNotes"]): string | null {
  const list = (notes ?? []).filter((n) => n.body.trim());
  if (!list.length) return null;
  return list.map((n) => `- [${formatOffset(n.offsetSeconds)}] ${inline(n.body)}`).join("\n");
}

// ---------------------------------------------------------------------------
// Ata

type Section = { title: string; body: string };

/** Ata de reunião em Markdown no layout da spec 12.3, com variações por modelo. */
export function renderMinutesMarkdown(analysis: MeetingAnalysis, ctx: MinutesContext): string {
  const t = ctx.template;
  const isVoting = t === "assembleia" || t === "condominio";
  const isSimple = t === "simplificada";
  const isExecutive = t === "executiva";
  const { start, end, duration } = meetingTimes(ctx.startedAtIso, ctx.durationSeconds, ctx.timeZone);

  const info: [string, string][] = [
    ["Assunto", orNd(ctx.meetingTitle || analysis.titulo)],
    ["Organização", orNd(ctx.organizationName)],
    ["Data", start ? formatDateBr(start) : NAO_DEFINIDO],
    ["Início", start ? formatClockBr(start) : NAO_DEFINIDO],
    ["Encerramento", end ? formatClockBr(end) : NAO_DEFINIDO],
    ["Duração", duration ?? NAO_DEFINIDO],
    ["Local ou plataforma", orNd(analysis.ata.local_plataforma)],
  ];
  if (isVoting) info.push(["Quórum", NAO_DEFINIDO]);

  const participants = participantLabels(ctx.participants);
  const participantsBody = participants.length
    ? participants.map((p) => `- ${inline(p.label)}`).join("\n")
    : `- ${NAO_DEFINIDO}`;

  const numbered: Section[] = [];
  const add = (title: string, body: string) => numbered.push({ title, body });

  const objective = orNd(analysis.ata.objetivo);
  const agenda = analysis.ata.pauta.length
    ? analysis.ata.pauta.map((p, i) => `${i + 1}. ${inline(p)}`).join("\n")
    : NAO_DEFINIDO;
  const decisionsTitle = isVoting ? "Votações e deliberações" : "Deliberações";

  if (isSimple) {
    add(decisionsTitle, decisionsBlock(analysis, isVoting));
    add("Plano de ação", actionPlanBlock(analysis, ctx.tasks));
    add("Pendências", pendingBlock(analysis));
  } else if (isExecutive) {
    add("Objetivo e resumo", `${labeled([["Objetivo", objective]])}\n\n${paragraphs(analysis.resumo_executivo)}`);
    add(decisionsTitle, decisionsBlock(analysis, isVoting));
    add("Plano de ação", actionPlanBlock(analysis, ctx.tasks));
    add("Pendências", pendingBlock(analysis));
    add("Próxima reunião", nextMeetingBlock(analysis));
  } else {
    add("Objetivo", objective);
    add(isVoting ? "Pauta (ordem do dia)" : "Pauta", agenda);
    add("Assuntos discutidos", subjectsBlock(analysis, NAO_DEFINIDO));
    if (t === "projetos") add("Status dos projetos", subjectsBlock(analysis, NAO_DEFINIDO));
    add(decisionsTitle, decisionsBlock(analysis, isVoting));
    add("Plano de ação", actionPlanBlock(analysis, ctx.tasks));
    add("Pendências", pendingBlock(analysis));
    add("Próxima reunião", nextMeetingBlock(analysis));
    add("Encerramento", orNd(analysis.ata.encerramento));
  }

  const out: string[] = [`# ATA DE REUNIÃO Nº ${ctx.number}`];
  if (ctx.isTest) out.push(TEST_DOCUMENT_WARNING);
  out.push("## Informações gerais", labeled(info));
  out.push("## Participantes", participantsBody);
  numbered.forEach((s, i) => out.push(`## ${i + 1}. ${s.title}`, s.body));
  const notes = notesBlock(ctx.userNotes);
  if (notes && !isSimple) out.push("## Anotações do usuário", notes);
  if (!isSimple) out.push("## Assinaturas", signatures(ctx.participants));
  return `${out.join("\n\n")}\n`;
}

// ---------------------------------------------------------------------------
// Resumo

/** Resumo completo da conversa em Markdown (título, resumos, assuntos, decisões...). */
export function renderSummaryMarkdown(analysis: MeetingAnalysis, ctx: SummaryContext): string {
  const { start, duration } = meetingTimes(ctx.startedAtIso, ctx.durationSeconds, ctx.timeZone);
  const out: string[] = [`# ${inline(analysis.titulo || ctx.meetingTitle) || NAO_DEFINIDO}`];
  if (ctx.isTest) out.push("> ⚠️ Resumo de TESTE gerado sem serviço real de IA. Não use como resumo verdadeiro.");
  const info: [string, string][] = [];
  if (ctx.meetingTitle && ctx.meetingTitle !== analysis.titulo) info.push(["Reunião", inline(ctx.meetingTitle)]);
  info.push(["Data", start ? `${formatDateBr(start)}, ${formatClockBr(start)}` : NAO_DEFINIDO]);
  info.push(["Duração", duration ?? NAO_DEFINIDO]);
  out.push(labeled(info));

  const section = (title: string, body: string) => out.push(`## ${title}`, body);
  const items = (list: Item[], empty: string) =>
    bullets(
      list.map((i) => i.descricao),
      empty,
    );

  section("Resumo rápido", paragraphs(analysis.resumo_rapido));
  section("Resumo executivo", paragraphs(analysis.resumo_executivo));
  section("Resumo detalhado", paragraphs(analysis.resumo_detalhado));
  section("Principais assuntos", subjectsBlock(analysis, "Nenhum assunto registrado."));
  section("Decisões", decisionsBlock(analysis, false));
  section("Riscos", items(analysis.riscos, "Nenhum risco citado."));
  section("Oportunidades", items(analysis.oportunidades, "Nenhuma oportunidade citada."));
  section("Perguntas sem resposta", items(analysis.perguntas_sem_resposta, "Nenhuma pergunta ficou sem resposta."));
  section("Próximos passos", items(analysis.proximos_passos, "Nenhum próximo passo registrado."));
  section(
    "Valores citados",
    analysis.valores_financeiros.length
      ? analysis.valores_financeiros
          .map((v) => `- **${inline(v.valor)}**${v.contexto ? ` — ${inline(v.contexto)}` : ""}`)
          .join("\n")
      : "Nenhum valor citado.",
  );
  section(
    "Compromissos",
    analysis.compromissos.length
      ? analysis.compromissos.map((c) => `- ${inline(c.descricao)} — **Responsável:** ${orNd(c.pessoa)}`).join("\n")
      : "Nenhum compromisso registrado.",
  );
  const toConfirm = [...analysis.informacoes_incompletas, ...analysis.contradicoes];
  if (toConfirm.length) section("Informações a confirmar", items(toConfirm, ""));
  const notes = notesBlock(ctx.userNotes);
  if (notes) section("Anotações do usuário", notes);
  section(
    "Palavras-chave",
    analysis.palavras_chave.length ? analysis.palavras_chave.map(inline).join(", ") : NAO_DEFINIDO,
  );
  return `${out.join("\n\n")}\n`;
}
