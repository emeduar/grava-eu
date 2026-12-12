import { Clock3, HardDrive } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { getCurrentUser } from "@/lib/auth/session";
import { getUsageSummary } from "@/lib/data/dashboard";
import { formatBytes, formatMinutes, percent } from "@/lib/format";

export async function UsageCard() {
  const user = await getCurrentUser();
  const usage = await getUsageSummary(user);
  if (!usage) return null;
  const rows = [
    {
      icon: Clock3,
      label: "Minutos de transcrição",
      used: formatMinutes(usage.minutesUsedSeconds),
      total: formatMinutes(usage.minutesLimitSeconds),
      pct: percent(usage.minutesUsedSeconds, usage.minutesLimitSeconds),
    },
    {
      icon: HardDrive,
      label: "Armazenamento",
      used: formatBytes(usage.storageUsedBytes),
      total: formatBytes(usage.storageLimitBytes),
      pct: percent(usage.storageUsedBytes, usage.storageLimitBytes),
    },
  ];
  return (
    <section aria-labelledby="usage-title" className="rounded-2xl border bg-card p-5 shadow-soft">
      <div className="mb-4 flex items-center justify-between">
        <h2 id="usage-title" className="font-semibold">
          Seu consumo
        </h2>
        <Badge variant="accent">Plano {usage.planName}</Badge>
      </div>
      <div className="space-y-4">
        {rows.map(({ icon: Icon, label, used, total, pct }) => (
          <div key={label} className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 text-muted-foreground">
                <Icon className="size-4" aria-hidden />
                {label}
              </span>
              <span className="tabular-nums">
                {used} <span className="text-muted-foreground">de {total}</span>
              </span>
            </div>
            <Progress value={pct} label={`${label}: ${pct}% usado`} />
          </div>
        ))}
      </div>
    </section>
  );
}
