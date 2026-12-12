/** Cores e estatísticas das vozes (spec 8). Puro e testável. */

/** Uma cor por voz, com contraste AA no claro e no escuro. */
export const SPEAKER_COLORS = [
  { dot: "bg-[#2563eb]", soft: "bg-[#2563eb]/12", text: "text-[#1d4ed8] dark:text-[#93b4ff]", ring: "ring-[#2563eb]/40" },
  { dot: "bg-[#c026d3]", soft: "bg-[#c026d3]/12", text: "text-[#a21caf] dark:text-[#f0a6fb]", ring: "ring-[#c026d3]/40" },
  { dot: "bg-[#d97706]", soft: "bg-[#d97706]/14", text: "text-[#9a5204] dark:text-[#fbbf5c]", ring: "ring-[#d97706]/40" },
  { dot: "bg-[#0d9488]", soft: "bg-[#0d9488]/12", text: "text-[#0f766e] dark:text-[#6ee7d8]", ring: "ring-[#0d9488]/40" },
  { dot: "bg-[#dc2626]", soft: "bg-[#dc2626]/10", text: "text-[#b91c1c] dark:text-[#fca5a5]", ring: "ring-[#dc2626]/40" },
  { dot: "bg-[#7c3aed]", soft: "bg-[#7c3aed]/12", text: "text-[#6d28d9] dark:text-[#c4b5fd]", ring: "ring-[#7c3aed]/40" },
  { dot: "bg-[#4d7c0f]", soft: "bg-[#4d7c0f]/14", text: "text-[#3f6212] dark:text-[#bef264]", ring: "ring-[#4d7c0f]/40" },
  { dot: "bg-[#0369a1]", soft: "bg-[#0369a1]/12", text: "text-[#075985] dark:text-[#7dd3fc]", ring: "ring-[#0369a1]/40" },
] as const;

export function speakerColor(index: number) {
  return SPEAKER_COLORS[((index % SPEAKER_COLORS.length) + SPEAKER_COLORS.length) % SPEAKER_COLORS.length];
}

export type SpeakerStat = {
  speakerId: string;
  seconds: number;
  turns: number;
  percent: number;
  firstSegmentId: string | null;
};

/**
 * Tempo de fala, número de intervenções e participação (spec 8).
 * Intervenção = sequência de falas seguidas da mesma voz.
 */
export function speakerStats(
  segments: { id: string; start: number; end: number; speakerId: string | null }[],
): Map<string, SpeakerStat> {
  const out = new Map<string, SpeakerStat>();
  let total = 0;
  let prev: string | null = null;
  for (const s of segments) {
    if (!s.speakerId) {
      prev = null;
      continue;
    }
    const dur = Math.max(0, s.end - s.start);
    total += dur;
    const st = out.get(s.speakerId) ?? { speakerId: s.speakerId, seconds: 0, turns: 0, percent: 0, firstSegmentId: s.id };
    st.seconds += dur;
    if (prev !== s.speakerId) st.turns += 1;
    out.set(s.speakerId, st);
    prev = s.speakerId;
  }
  // Percentuais que somam 100 (maior resto)
  const list = [...out.values()];
  if (total > 0) {
    const raw = list.map((s) => (s.seconds / total) * 100);
    const floors = raw.map(Math.floor);
    let rest = 100 - floors.reduce((a, b) => a + b, 0);
    const order = raw.map((v, i) => [v - floors[i], i] as const).sort((a, b) => b[0] - a[0]);
    for (const [, i] of order) {
      if (rest <= 0) break;
      floors[i] += 1;
      rest -= 1;
    }
    list.forEach((s, i) => (s.percent = floors[i]));
  }
  return out;
}

export function formatSpeakingTime(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

/** Índice do trecho tocando agora (busca binária por início). */
export function activeSegmentIndex(segments: { start: number; end: number }[], t: number): number {
  let lo = 0;
  let hi = segments.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid].start <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (found >= 0 && t <= segments[found].end + 0.5) return found;
  return -1;
}
