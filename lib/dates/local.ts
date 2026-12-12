/**
 * Datas "de calendário" no fuso da reunião. Tudo aqui é puro (sem relógio do
 * servidor): a base é sempre um instante ISO + um fuso IANA.
 */

export const DEFAULT_TIME_ZONE = "America/Sao_Paulo";

/** Data de calendário simples (mês 1..12). */
export type CalendarDate = { year: number; month: number; day: number };

export type LocalDateTime = CalendarDate & {
  hour: number;
  minute: number;
  /** 0 = domingo ... 6 = sábado */
  weekday: number;
};

export const WEEKDAYS_PT = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
] as const;

function safeTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
    return timeZone;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** Converte um instante ISO na data/hora local do fuso. null se o ISO for inválido. */
export function toLocalDateTime(iso: string, timeZone: string): LocalDateTime | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: safeTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? NaN);
  const local = { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
  if (Object.values(local).some((n) => Number.isNaN(n))) return null;
  return { ...local, weekday: weekdayOf(local) };
}

function toUtc(d: CalendarDate): Date {
  return new Date(Date.UTC(d.year, d.month - 1, d.day));
}

function fromUtc(date: Date): CalendarDate {
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

/** 0 = domingo ... 6 = sábado */
export function weekdayOf(d: CalendarDate): number {
  return toUtc(d).getUTCDay();
}

export function addDays(d: CalendarDate, days: number): CalendarDate {
  const date = toUtc(d);
  date.setUTCDate(date.getUTCDate() + days);
  return fromUtc(date);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Soma meses; se o dia não existir no mês de destino, usa o último dia do mês. */
export function addMonths(d: CalendarDate, months: number): CalendarDate {
  const index = d.year * 12 + (d.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return { year, month, day: Math.min(d.day, daysInMonth(year, month)) };
}

export function isValidCalendarDate(d: CalendarDate): boolean {
  return (
    Number.isInteger(d.year) &&
    Number.isInteger(d.month) &&
    Number.isInteger(d.day) &&
    d.month >= 1 &&
    d.month <= 12 &&
    d.day >= 1 &&
    d.day <= daysInMonth(d.year, d.month)
  );
}

export function compareDates(a: CalendarDate, b: CalendarDate): number {
  return toUtc(a).getTime() - toUtc(b).getTime();
}

const pad = (n: number, size = 2) => String(n).padStart(size, "0");

/** AAAA-MM-DD */
export function toIsoDate(d: CalendarDate): string {
  return `${pad(d.year, 4)}-${pad(d.month)}-${pad(d.day)}`;
}

/** Lê AAAA-MM-DD (data real). null se inválida. */
export function parseIsoDate(value: string | null | undefined): CalendarDate | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!m) return null;
  const d = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  return isValidCalendarDate(d) ? d : null;
}

/** dd/mm/aaaa */
export function formatDateBr(d: CalendarDate): string {
  return `${pad(d.day)}/${pad(d.month)}/${pad(d.year, 4)}`;
}

/** 09h30 */
export function formatClockBr(t: { hour: number; minute: number }): string {
  return `${pad(t.hour)}h${pad(t.minute)}`;
}

/** 00:12:35 (posição no áudio) */
export function formatOffset(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** "42 minutos", "1 hora e 5 minutos", "2 horas". null se não houver duração. */
export function formatDurationPt(seconds: number | null | undefined): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return null;
  const totalMinutes = seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const min = `${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
  if (hours === 0) return min;
  const h = `${hours} ${hours === 1 ? "hora" : "horas"}`;
  return minutes === 0 ? h : `${h} e ${min}`;
}
