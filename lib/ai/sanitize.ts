import { compareDates, parseIsoDate, toLocalDateTime } from "@/lib/dates/local";
import { normalize, resolveRelativeDate } from "@/lib/dates/relative";
import { speakerLabels } from "./prompt";
import { meetingAnalysisSchema, type AnalysisInput, type MeetingAnalysis } from "./schema";

/**
 * Conferência determinística depois da IA (spec 11.1 "não inventar").
 * Nada aqui chama a IA: só remove/zera o que não tem respaldo na transcrição.
 *
 * - evidências com ids inexistentes são descartadas;
 * - decisões, tarefas, compromissos, valores e deliberações sem nenhuma
 *   evidência válida são removidos (com aviso);
 * - responsável/pessoa/"who" só fica se for um participante ou aparecer
 *   literalmente nas falas de evidência; senão vira null;
 * - responsavel_speaker só fica se for uma voz real que fala nas evidências;
 * - prazo_texto precisa aparecer nas falas de evidência; prazo_data é
 *   recalculado a partir da data da reunião (lib/dates/relative.ts);
 * - valores financeiros precisam ter os mesmos dígitos nas falas;
 * - textos aparados, listas de palavras-chave sem repetição.
 */
export function sanitizeAnalysis(
  analysis: MeetingAnalysis,
  input: AnalysisInput,
): { analysis: MeetingAnalysis; warnings: string[] } {
  const warnings: string[] = [];
  const a = trimDeep(structuredClone(analysis)) as MeetingAnalysis;

  const segments = new Map(input.segments.map((s) => [s.id, s]));
  const speakerIds = new Set(input.speakers.map((s) => s.id));
  const labels = [...speakerLabels(input).values()].map((l) => normalizeText(l.label));

  const cleanIds = (ids: string[]) => [...new Set(ids.filter((id) => segments.has(id)))];
  const evidenceText = (ids: string[]) => normalizeText(ids.map((id) => segments.get(id)?.text ?? "").join(" \n "));
  const nullIfEmpty = (v: string | null) => (v && v.length ? v : null);

  /** Nome aceito: participante (nome completo ou parte dele) ou citado nas falas de evidência. */
  const checkName = (name: string | null, ids: string[], where: string): string | null => {
    const value = nullIfEmpty(name);
    if (!value) return null;
    const n = normalizeText(value);
    const words = n.split(" ");
    const isSpeaker = labels.some((l) => l === n || words.every((w) => l.split(" ").includes(w)));
    if (isSpeaker || containsPhrase(evidenceText(ids), n)) return value;
    warnings.push(`${where}: responsável "${value}" não aparece na conversa e foi removido.`);
    return null;
  };

  const dropWithoutEvidence = <T extends { evidencias: string[] }>(
    items: T[],
    label: string,
    describe: (i: T) => string,
  ) =>
    items.filter((item) => {
      item.evidencias = cleanIds(item.evidencias);
      if (item.evidencias.length) return true;
      warnings.push(`${label} sem evidência na transcrição foi removido(a): "${describe(item)}".`);
      return false;
    });

  // Listas que só têm as evidências filtradas.
  for (const key of [
    "principais_assuntos",
    "pendencias",
    "riscos",
    "oportunidades",
    "perguntas_sem_resposta",
    "proximos_passos",
    "contradicoes",
    "informacoes_incompletas",
  ] as const) {
    for (const item of a[key]) item.evidencias = cleanIds(item.evidencias);
  }
  a.proxima_reuniao.evidencias = cleanIds(a.proxima_reuniao.evidencias);
  a.proxima_reuniao.sugestao = nullIfEmpty(a.proxima_reuniao.sugestao);
  a.proxima_reuniao.data_texto = nullIfEmpty(a.proxima_reuniao.data_texto);

  a.decisoes = dropWithoutEvidence(
    a.decisoes.filter((d) => d.descricao),
    "Decisão",
    (d) => d.descricao,
  );
  a.ata.deliberacoes = dropWithoutEvidence(
    a.ata.deliberacoes.filter((d) => d.descricao),
    "Deliberação",
    (d) => d.descricao,
  );

  a.compromissos = dropWithoutEvidence(a.compromissos, "Compromisso", (c) => c.descricao).map((c) => ({
    ...c,
    pessoa: checkName(c.pessoa, c.evidencias, `Compromisso "${c.descricao}"`),
  }));

  a.valores_financeiros = dropWithoutEvidence(a.valores_financeiros, "Valor", (v) => v.valor).filter((v) => {
    const text = evidenceText(v.evidencias);
    const digits = v.valor.replace(/\D/g, "");
    const ok = digits ? text.replace(/\D/g, "").includes(digits) : containsPhrase(text, normalizeText(v.valor));
    if (!ok) warnings.push(`Valor "${v.valor}" não aparece nas falas citadas e foi removido.`);
    return ok;
  });

  const meetingDay = toLocalDateTime(input.meetingStartedAt, input.timeZone);

  a.tarefas = dropWithoutEvidence(
    a.tarefas.filter((t) => t.titulo),
    "Tarefa",
    (t) => t.titulo,
  ).map((t) => {
    const where = `Tarefa "${t.titulo}"`;
    const text = evidenceText(t.evidencias);
    const task = { ...t, descricao: nullIfEmpty(t.descricao) };
    task.responsavel = checkName(t.responsavel, t.evidencias, where);

    const speaker = nullIfEmpty(t.responsavel_speaker);
    const speaksInEvidence = speaker && t.evidencias.some((id) => segments.get(id)?.speakerId === speaker);
    if (speaker && (!speakerIds.has(speaker) || !speaksInEvidence)) {
      warnings.push(`${where}: voz "${speaker}" não confere com as falas de evidência e foi removida.`);
    }
    task.responsavel_speaker = speaker && speakerIds.has(speaker) && speaksInEvidence ? speaker : null;

    // Prazo: precisa ter sido dito; a data é calculada aqui, não pela IA.
    let prazoTexto = nullIfEmpty(t.prazo_texto);
    if (prazoTexto && !containsPhrase(text, stripDeadlinePrefix(normalizeText(prazoTexto)))) {
      warnings.push(`${where}: prazo "${prazoTexto}" não aparece nas falas citadas e foi removido.`);
      prazoTexto = null;
    }
    task.prazo_texto = prazoTexto;
    if (!prazoTexto) {
      task.prazo_data = null;
    } else {
      const ours = resolveRelativeDate(prazoTexto, input.meetingStartedAt, input.timeZone);
      const theirs = parseIsoDate(t.prazo_data);
      if (ours) {
        if (t.prazo_data && t.prazo_data !== ours) {
          warnings.push(`${where}: data do prazo corrigida de ${t.prazo_data} para ${ours} ("${prazoTexto}").`);
        }
        task.prazo_data = ours;
      } else {
        if (theirs || t.prazo_data) {
          warnings.push(`${where}: não foi possível confirmar a data de "${prazoTexto}"; ficou sem data.`);
        }
        task.prazo_data = null;
      }
      if (task.prazo_data && meetingDay) {
        const d = parseIsoDate(task.prazo_data)!;
        if (compareDates(d, meetingDay) < 0) task.prazo_data = null;
      }
    }
    return task;
  });

  a.plano_5w2h = a.plano_5w2h.map((p) => {
    const evidencias = cleanIds(p.evidencias);
    const out = { ...p, evidencias };
    for (const k of ["what", "why", "where", "when", "how", "how_much"] as const) out[k] = nullIfEmpty(p[k]);
    out.who = checkName(p.who, evidencias, `Plano 5W2H "${p.what ?? ""}"`);
    return out;
  });

  a.ata.objetivo = nullIfEmpty(a.ata.objetivo);
  a.ata.local_plataforma = nullIfEmpty(a.ata.local_plataforma);
  a.ata.encerramento = nullIfEmpty(a.ata.encerramento);
  a.ata.pauta = dedupe(a.ata.pauta);
  a.palavras_chave = dedupe(a.palavras_chave);
  a.categorias = dedupe(a.categorias);
  a.etiquetas = dedupe(a.etiquetas);

  return { analysis: meetingAnalysisSchema.parse(a), warnings };
}

function trimDeep(value: unknown): unknown {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(trimDeep);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, trimDeep(v)]));
  }
  return value;
}

function dedupe(list: string[]): string[] {
  const seen = new Set<string>();
  return list.filter((item) => {
    const key = normalizeText(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Minúsculas, sem acentos, sem pontuação (mantém dígitos e "R$"). */
export function normalizeText(text: string): string {
  return normalize(text)
    .replace(/[-–—_/.'´`]/g, " ")
    .replace(/[^\p{L}\p{N}$ ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripDeadlinePrefix(text: string): string {
  return text.replace(/^(ate|para|pra|no maximo|antes de)\s+(o|a|os|as)?\s*/, "").trim() || text;
}

function containsPhrase(haystack: string, needle: string): boolean {
  if (!needle) return false;
  return ` ${haystack} `.includes(` ${needle} `);
}
