import type { Metadata } from "next";
import { CheckSquare } from "lucide-react";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { TasksList } from "@/components/tasks/tasks-list";
import { SectionBoundary } from "@/components/ui/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/session";
import { getOpenTasks } from "@/lib/data/tasks";

export const metadata: Metadata = { title: "Tarefas" };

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
  return <TasksList tasks={tasks} timeZone={user.timezone} />;
}
