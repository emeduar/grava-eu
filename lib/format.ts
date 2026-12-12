export function greeting(date: Date, timeZone: string): string {
  const hour = Number(
    new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone }).format(date),
  );
  if (hour < 5) return "Boa noite";
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function longDate(date: Date, timeZone: string): string {
  const s = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone }).format(date);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 GB";
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toLocaleString("pt-BR", { maximumFractionDigits: gb >= 10 ? 0 : 1 })} GB`;
  const mb = bytes / 1024 ** 2;
  return `${mb.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} MB`;
}

export function formatMinutes(seconds: number): string {
  return `${Math.floor(seconds / 60).toLocaleString("pt-BR")} min`;
}

export function percent(used: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((used / total) * 100));
}
