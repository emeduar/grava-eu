import {
  addDays,
  addMonths,
  compareDates,
  daysInMonth,
  isValidCalendarDate,
  toIsoDate,
  toLocalDateTime,
  type CalendarDate,
} from "./local";

/**
 * Converte um prazo dito em português ("até sexta-feira", "amanhã",
 * "15/12", "daqui a duas semanas") numa data AAAA-MM-DD, usando a data da
 * reunião no fuso da reunião como base (spec 13.5). Função pura.
 *
 * Retorna null quando o texto não traz um prazo calculável ou é ambíguo
 * (ex.: "semana que vem" sem dia, "fim de semana", "mês que vem", "sexta passada").
 *
 * Regras de dia da semana (semana de calendário brasileira: domingo a sábado):
 * - "sexta-feira", "até sexta", "na sexta": a primeira sexta DEPOIS do dia da
 *   reunião. Dita numa sexta, é a sexta seguinte (para o mesmo dia, use "hoje").
 * - "nesta/esta/essa/nessa sexta": dita numa sexta, é o próprio dia.
 * - "próxima sexta", "sexta que vem", "sexta da semana que vem": a primeira
 *   sexta depois de hoje; se ela cair ainda nesta semana, soma 7 dias.
 * - "segunda".."sexta" sem "-feira" só contam com preposição antes
 *   ("até", "na", "para"...) ou "que vem" depois, para não confundir com
 *   ordinais ("segunda versão").
 * - "fim da semana": a sexta-feira desta semana (ou a próxima, se já passou).
 * - "fim do mês": último dia do mês da reunião ("do mês que vem": do seguinte).
 * - "dia 15": dia 15 deste mês; se já passou, do mês seguinte.
 * - "15/12" e "15 de dezembro" sem ano: este ano; se já passou, o ano seguinte.
 * - "em 3 dias", "daqui a duas semanas", "em um mês", "em 5 dias úteis"
 *   (dias úteis pulam sábados e domingos; feriados não são considerados).
 */
export function resolveRelativeDate(text: string, meetingStartedAtIso: string, timeZone: string): string | null {
  const local = toLocalDateTime(meetingStartedAtIso, timeZone);
  if (!local || !text) return null;
  const today: CalendarDate = { year: local.year, month: local.month, day: local.day };
  const result = resolve(normalize(text), today, local.weekday);
  return result && isValidCalendarDate(result) ? toIsoDate(result) : null;
}

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[º°]/g, "o")
    .replace(/[,;:!?()"“”]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const MONTHS: Record<string, number> = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12,
};

const NUMBER_WORDS: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  quatorze: 14,
  catorze: 14,
  quinze: 15,
  vinte: 20,
  trinta: 30,
};

const WEEKDAY_INDEX: Record<string, number> = {
  domingo: 0,
  segunda: 1,
  terca: 2,
  quarta: 3,
  quinta: 4,
  sexta: 5,
  sabado: 6,
};

const NUMBER_RE = `(\\d{1,3}|${Object.keys(NUMBER_WORDS).join("|")})`;
const MONTH_RE = `(${Object.keys(MONTHS).join("|")})`;
const NEXT_RE = /\bproxim[oa]s?\b|\bque vem\b|\bsemana seguinte\b/;
const THIS_RE = /\b(nesta|nessa|esta|essa|neste|nesse|este|esse)\s+$/;
const WEEKDAY_PREP_RE = /\b(ate|na|no|nesta|nessa|esta|essa|proxima|para|pra|a|de|toda)\s+$/;

function toNumber(token: string): number {
  return /^\d+$/.test(token) ? Number(token) : (NUMBER_WORDS[token] ?? NaN);
}

/** Ano para dia/mês sem ano: este ano, ou o próximo se a data já passou. */
function withInferredYear(today: CalendarDate, month: number, day: number): CalendarDate | null {
  const candidate = { year: today.year, month, day };
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (isValidCalendarDate(candidate) && compareDates(candidate, today) >= 0) return candidate;
  const next = { year: today.year + 1, month, day };
  return isValidCalendarDate(next) ? next : null;
}

function addBusinessDays(start: CalendarDate, startWeekday: number, n: number): CalendarDate {
  let date = start;
  let weekday = startWeekday;
  let left = n;
  while (left > 0) {
    date = addDays(date, 1);
    weekday = (weekday + 1) % 7;
    if (weekday !== 0 && weekday !== 6) left--;
  }
  return date;
}

function resolve(t: string, today: CalendarDate, dow: number): CalendarDate | null {
  if (!t) return null;
  // Passado nunca é prazo.
  if (/\bpassad[oa]s?\b|\bontem\b|\banteontem\b/.test(t)) return null;

  // 15/12, 15/12/2026, 15/12/26, 15-12-2026
  const numeric = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?\b/.exec(t);
  if (numeric) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    if (numeric[3]) {
      const year = numeric[3].length === 2 ? 2000 + Number(numeric[3]) : Number(numeric[3]);
      const d = { year, month, day };
      return isValidCalendarDate(d) ? d : null;
    }
    return withInferredYear(today, month, day);
  }

  // 15 de dezembro (de 2026), 1o de março, primeiro de maio
  const longForm = new RegExp(`\\b(\\d{1,2}|1o|primeiro)\\s+de\\s+${MONTH_RE}(?:\\s+de\\s+(\\d{4}))?\\b`).exec(t);
  if (longForm) {
    const day = longForm[1] === "primeiro" || longForm[1] === "1o" ? 1 : Number(longForm[1]);
    const month = MONTHS[longForm[2]];
    if (longForm[3]) {
      const d = { year: Number(longForm[3]), month, day };
      return isValidCalendarDate(d) ? d : null;
    }
    return withInferredYear(today, month, day);
  }

  // dia 15, dia primeiro
  const dayOnly = /\bdia\s+(\d{1,2}|1o|primeiro)\b/.exec(t);
  if (dayOnly) {
    const day = dayOnly[1] === "primeiro" || dayOnly[1] === "1o" ? 1 : Number(dayOnly[1]);
    if (day < 1 || day > 31) return null;
    const month = day >= today.day ? today : addMonths({ ...today, day: 1 }, 1);
    const d = { year: month.year, month: month.month, day };
    return isValidCalendarDate(d) ? d : null;
  }

  // em 3 dias, daqui a duas semanas, dentro de um mês, em 5 dias úteis
  const span = new RegExp(
    `\\b(?:em|daqui a|daqui|dentro de|no prazo de|prazo de)\\s+${NUMBER_RE}\\s+(dias? uteis|dia util|dias?|semanas?|mes|meses)\\b`,
  ).exec(t);
  if (span) {
    const n = toNumber(span[1]);
    if (!Number.isFinite(n) || n <= 0 || n > 366) return null;
    const unit = span[2];
    if (unit.endsWith("uteis") || unit.endsWith("util")) return addBusinessDays(today, dow, n);
    if (unit.startsWith("dia")) return addDays(today, n);
    if (unit.startsWith("semana")) return addDays(today, n * 7);
    return addMonths(today, n);
  }

  if (/\bdepois de amanha\b/.test(t)) return addDays(today, 2);
  if (/\bamanha\b/.test(t)) return addDays(today, 1);
  if (/\bhoje\b/.test(t)) return today;

  if (/\b(fim|final)\s+do\s+ano\b/.test(t)) return { year: today.year, month: 12, day: 31 };

  if (/\b(fim|final)\s+do\s+(proximo\s+)?mes\b/.test(t)) {
    const base = NEXT_RE.test(t) ? addMonths({ ...today, day: 1 }, 1) : today;
    return { year: base.year, month: base.month, day: daysInMonth(base.year, base.month) };
  }

  const weekday = matchWeekday(t);
  if (weekday) {
    let diff = (weekday.index - dow + 7) % 7;
    if (diff === 0 && !weekday.isThis) diff = 7;
    if (weekday.isNext && dow + diff <= 6) diff += 7;
    return addDays(today, diff);
  }

  // "fim de semana" (sábado/domingo) é ambíguo; "fim da semana" = sexta-feira.
  if (/\b(fim|final)\s+da\s+(proxima\s+)?semana\b/.test(t)) {
    const fridayThisWeek = 5 - dow; // -1 no sábado
    if (NEXT_RE.test(t)) return addDays(today, fridayThisWeek + 7);
    return addDays(today, fridayThisWeek >= 0 ? fridayThisWeek : fridayThisWeek + 7);
  }

  return null;
}

function matchWeekday(t: string): { index: number; isNext: boolean; isThis: boolean } | null {
  const re = /\b(segunda|terca|quarta|quinta|sexta)(?:[- ]feira)?\b|\b(sabado|domingo)\b/g;
  for (const m of t.matchAll(re)) {
    const name = m[1] ?? m[2];
    const before = t.slice(0, m.index);
    const after = t.slice(m.index + m[0].length);
    const accepted =
      Boolean(m[2]) ||
      m[0].includes("feira") ||
      m.index === 0 ||
      WEEKDAY_PREP_RE.test(before) ||
      /^\s+que vem\b/.test(after);
    if (!accepted) continue;
    return { index: WEEKDAY_INDEX[name], isNext: NEXT_RE.test(t), isThis: THIS_RE.test(before) };
  }
  return null;
}
