/** Status e prioridades do plano de ação (spec 13.2 e 13.3). */
export const TASK_STATUS: Record<string, { label: string; tone: "default" | "accent" | "warning" | "record" | "outline" }> = {
  awaiting_confirmation: { label: "Aguardando confirmação", tone: "warning" },
  todo: { label: "Pendente", tone: "outline" },
  in_progress: { label: "Em andamento", tone: "default" },
  waiting: { label: "Aguardando terceiros", tone: "outline" },
  blocked: { label: "Bloqueada", tone: "record" },
  done: { label: "Concluída", tone: "accent" },
  canceled: { label: "Cancelada", tone: "outline" },
};

export const TASK_STATUS_ORDER = ["awaiting_confirmation", "todo", "in_progress", "blocked", "waiting", "done", "canceled"] as const;

export const TASK_PRIORITY: Record<string, string> = { low: "Baixa", medium: "Média", high: "Alta", urgent: "Urgente" };

export const TASK_FIELD_LABEL: Record<string, string> = {
  title: "Título",
  description: "Descrição",
  assignee_name: "Responsável",
  status: "Status",
  priority: "Prioridade",
  due_at: "Prazo",
  start_at: "Início",
  notes: "Observações",
};

export const OPEN_TASK_STATUSES = ["awaiting_confirmation", "todo", "in_progress", "waiting", "blocked"] as const;
