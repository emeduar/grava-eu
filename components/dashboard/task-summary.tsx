import Link from "next/link";
import { AlarmClock, ChevronRight, ListTodo } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getTaskCounts } from "@/lib/data/dashboard";
import { cn } from "@/lib/utils";

export async function TaskSummary() {
  const user = await getCurrentUser();
  const { pending, overdue } = await getTaskCounts(user);
  const items = [
    { label: pending === 1 ? "pendente" : "pendentes", value: pending, icon: ListTodo, tone: "default" as const },
    { label: overdue === 1 ? "atrasada" : "atrasadas", value: overdue, icon: AlarmClock, tone: overdue > 0 ? ("warning" as const) : ("default" as const) },
  ];
  return (
    <div className="grid grid-cols-2 gap-3">
      {items.map(({ label, value, icon: Icon, tone }) => (
        <Link
          key={label}
          href="/tasks"
          aria-label={`${value} tarefas ${label}`}
          className="group flex items-center gap-2.5 rounded-2xl border bg-card p-3.5 shadow-soft sm:gap-3 sm:p-4 transition-colors hover:bg-muted/60"
        >
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-xl",
              tone === "warning" ? "bg-warning/15 text-warning" : "bg-secondary text-primary",
            )}
          >
            <Icon className="size-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xl leading-none font-semibold tabular-nums">{value}</span>
            <span className="mt-1 block truncate text-[13px] text-muted-foreground">
              <span className="hidden sm:inline">{value === 1 ? "tarefa " : "tarefas "}</span>
              {label}
            </span>
          </span>
          <ChevronRight className="hidden size-4 text-muted-foreground transition-transform sm:block group-hover:translate-x-0.5" aria-hidden />
        </Link>
      ))}
    </div>
  );
}
