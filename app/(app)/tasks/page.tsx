import type { Metadata } from "next";
import { CheckSquare, Circle } from "lucide-react";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionBoundary } from "@/components/ui/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/session";
import { getOpenTasks } from "@/lib/data/tasks";
import { TASK_STATUS } from "@/lib/task-status";

export const metadata: Metadata = { title: "Tarefas" };

const PRIORITY = { low: "Baixa", medium: "Média", high: "Alta", urgent: "Urgente" } as const;

export default function TasksPage() {
  return (
    <>
      <PageHeader title="Tarefas" description="O plano de ação das suas conversas, com responsáveis e prazos." />
      <SectionBoundary label="suas tarefas">
        <Suspense fallback={<Skeleton className="h-72 rounded-2xl" />}>
          <TasksContent />
        </Suspense>
      </SectionBoundary>
    </>
  );
}

async function TasksContent() {
  const user = await getCurrentUser();
  const tasks = await getOpenTasks(user);
  if (tasks.length === 0) {
    return (
      <EmptyState
        icon={CheckSquare}
        title="Nenhuma tarefa pendente"
        description="Quando o Grava Eu gerar o plano de ação de uma conversa, as tarefas aparecem aqui."
      />
    );
  }
  return (
    <ul className="divide-y rounded-2xl border bg-card shadow-soft">
      {tasks.map((t) => {
        const overdue = t.overdue;
        return (
          <li key={t.id} className="flex items-start gap-3 p-4">
            <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-medium">{t.title}</p>
              <div className="flex flex-wrap gap-2 text-[13px] text-muted-foreground">
                {t.assigneeName ? <span>{t.assigneeName}</span> : null}
                {t.dueAt ? (
                  <Badge variant={overdue ? "warning" : "outline"}>
                    {overdue ? "Atrasada · " : ""}
                    {new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: user.timezone }).format(new Date(t.dueAt))}
                  </Badge>
                ) : null}
                <Badge variant="outline">{PRIORITY[t.priority as keyof typeof PRIORITY] ?? t.priority}</Badge>
                {t.status !== "todo" ? (
                  <Badge variant={TASK_STATUS[t.status]?.tone ?? "outline"}>{TASK_STATUS[t.status]?.label ?? t.status}</Badge>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
