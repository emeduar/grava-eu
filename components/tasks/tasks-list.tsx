"use client";

import { Check, Circle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { TaskRow } from "@/lib/data/tasks";
import { setTaskListStatus } from "@/lib/actions/documents";
import { TASK_STATUS } from "@/lib/task-status";

const PRIORITY = { low: "Baixa", medium: "Média", high: "Alta", urgent: "Urgente" } as const;

export function TasksList({ tasks, timeZone }: { tasks: TaskRow[]; timeZone: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <ul className="divide-y rounded-2xl border bg-card shadow-soft">
      {tasks.map((task) => {
        const awaiting = task.status === "awaiting_confirmation";
        const title = (
          <>
            <p className="font-medium">{task.title}</p>
            <div className="flex flex-wrap gap-2 text-[13px] text-muted-foreground">
              {task.assigneeName ? <span>{task.assigneeName}</span> : null}
              {task.dueAt ? (
                <Badge variant={task.overdue ? "warning" : "outline"}>
                  {task.overdue ? "Atrasada · " : ""}
                  {new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone }).format(new Date(task.dueAt))}
                </Badge>
              ) : null}
              <Badge variant="outline">{PRIORITY[task.priority as keyof typeof PRIORITY] ?? task.priority}</Badge>
              <Badge variant={TASK_STATUS[task.status]?.tone ?? "outline"}>{TASK_STATUS[task.status]?.label ?? task.status}</Badge>
            </div>
          </>
        );
        return (
          <li key={task.id} className="flex items-start gap-3 p-4">
            {awaiting ? <Circle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden /> : null}
            <div className="min-w-0 flex-1 space-y-1">{title}</div>
            {awaiting && task.meetingId ? (
              <Button asChild size="sm" variant="outline"><Link href={`/meetings/${task.meetingId}`}>Revisar sugestão</Link></Button>
            ) : task.status !== "done" ? (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => {
                const result = await setTaskListStatus(task.id, "done");
                if (!result.ok) toast.error(result.error === "confirmation_required" ? "Revise e confirme a sugestão na conversa primeiro." : "Não foi possível concluir a tarefa.");
                else { toast.success("Tarefa concluída."); router.refresh(); }
              })}>
                <Check aria-hidden /> Concluir
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
