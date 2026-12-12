"use client";

import { Check, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createTask, deleteTask, updateTask } from "@/lib/actions/documents";
import { NAO_DEFINIDO } from "@/lib/ai/schema";
import type { MeetingTask } from "@/lib/data/documents";
import { TASK_FIELD_LABEL, TASK_PRIORITY, TASK_STATUS, TASK_STATUS_ORDER } from "@/lib/task-status";
import { cn } from "@/lib/utils";
import { errorMessage, useDocs } from "./context";
import { Evidence } from "./evidence";

function toDateInput(iso: string | null, timeZone: string) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
function fromDateInput(v: string): string | null {
  // Prazo no fim do dia útil (18h de Brasília)
  return v ? new Date(`${v}T18:00:00-03:00`).toISOString() : null;
}

function TaskDialog({ task, onClose, timeZone }: { task: MeetingTask | null; onClose: () => void; timeZone: string }) {
  const { meetingId, docs } = useDocs();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [assignee, setAssignee] = useState(task?.assigneeName ?? "");
  const [due, setDue] = useState(toDateInput(task?.dueAt ?? null, timeZone));
  const [priority, setPriority] = useState(task?.priority ?? "medium");
  const [status, setStatus] = useState(task?.status ?? "todo");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const names = [...new Set(docs.speakers.filter((s) => s.isIdentified).map((s) => s.name))];

  function save() {
    start(async () => {
      const res = task
        ? await updateTask(meetingId, task.id, {
            title,
            description: description || null,
            assignee_name: assignee || null,
            due_at: fromDateInput(due),
            priority: priority as "medium",
            status: status as "todo",
            notes: notes || null,
          })
        : await createTask(meetingId, title, assignee || null, fromDateInput(due));
      if (!res.ok) toast.error(errorMessage(res.error));
      else {
        toast.success(task ? "Tarefa atualizada." : "Tarefa criada.");
        onClose();
        router.refresh();
      }
    });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={task ? "Editar tarefa" : "Nova tarefa"}>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="t-title">Atividade</Label>
            <Input id="t-title" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} />
          </div>
          {task ? (
            <div className="space-y-1.5">
              <Label htmlFor="t-desc">Descrição</Label>
              <Textarea id="t-desc" rows={2} value={description} maxLength={4000} onChange={(e) => setDescription(e.target.value)} />
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="t-who">Responsável</Label>
              <Input id="t-who" list="t-names" value={assignee} maxLength={120} placeholder={NAO_DEFINIDO} onChange={(e) => setAssignee(e.target.value)} />
              <datalist id="t-names">
                {names.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-due">Prazo</Label>
              <Input id="t-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </div>
          </div>
          {task ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="t-status">Status</Label>
                <Select id="t-status" value={status} onChange={(e) => setStatus(e.target.value)}>
                  {TASK_STATUS_ORDER.map((s) => (
                    <option key={s} value={s}>
                      {TASK_STATUS[s].label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="t-prio">Prioridade</Label>
                <Select id="t-prio" value={priority} onChange={(e) => setPriority(e.target.value)}>
                  {Object.entries(TASK_PRIORITY).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          ) : null}
          {task ? (
            <div className="space-y-1.5">
              <Label htmlFor="t-notes">Observações</Label>
              <Textarea id="t-notes" rows={2} value={notes} maxLength={4000} onChange={(e) => setNotes(e.target.value)} />
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button disabled={pending || !title.trim()} onClick={save}>
              Salvar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function TasksPanel({ timeZone, waiting }: { timeZone: string; waiting: React.ReactNode }) {
  const { meetingId, docs, canEdit } = useDocs();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<MeetingTask | "new" | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const fmtDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone });
  const fmtDateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone });

  if (!docs.summary && docs.tasks.length === 0) return <>{waiting}</>;
  const awaiting = docs.tasks.filter((t) => t.status === "awaiting_confirmation");

  function act(fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) {
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(errorMessage(res.error ?? ""));
      else {
        toast.success(msg);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-sm">
          {awaiting.length
            ? `${awaiting.length} ${awaiting.length === 1 ? "tarefa sugerida aguarda" : "tarefas sugeridas aguardam"} sua confirmação. Confira a evidência antes de confirmar.`
            : "Tarefas desta conversa. O que não foi dito aparece como “Não definido”."}
        </p>
        {canEdit ? (
          <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
            <Plus aria-hidden /> Nova tarefa
          </Button>
        ) : null}
      </div>

      {docs.tasks.length === 0 ? (
        <p className="bg-card text-muted-foreground rounded-2xl border p-5 text-sm">Nenhuma tarefa foi identificada na conversa.</p>
      ) : (
        <ul className="space-y-3">
          {docs.tasks.map((t) => {
            const st = TASK_STATUS[t.status] ?? { label: t.status, tone: "outline" as const };
            const overdue = t.dueAt && !["done", "canceled"].includes(t.status) && new Date(t.dueAt).getTime() < now;
            return (
              <li
                key={t.id}
                className={cn(
                  "bg-card shadow-soft space-y-2.5 rounded-2xl border p-4",
                  t.status === "awaiting_confirmation" && "border-warning/50",
                  t.status === "done" && "opacity-75",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className={cn("min-w-0 flex-1 font-medium", t.status === "done" && "line-through")}>{t.title}</p>
                  <Badge variant={st.tone}>{st.label}</Badge>
                </div>
                {t.description ? <p className="text-muted-foreground text-sm">{t.description}</p> : null}
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-muted-foreground text-xs">Responsável</dt>
                    <dd className={t.assigneeName ? "" : "text-muted-foreground italic"}>{t.assigneeName ?? NAO_DEFINIDO}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground text-xs">Prazo</dt>
                    <dd className={cn(!t.dueAt && "text-muted-foreground italic", overdue && "text-record font-medium")}>
                      {t.dueAt ? `${overdue ? "Atrasada · " : ""}${fmtDate.format(new Date(t.dueAt))}` : NAO_DEFINIDO}
                    </dd>
                    {t.dueText ? <dd className="text-muted-foreground text-xs">dito: “{t.dueText}”</dd> : null}
                  </div>
                  <div>
                    <dt className="text-muted-foreground text-xs">Prioridade</dt>
                    <dd>{TASK_PRIORITY[t.priority] ?? t.priority}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground text-xs">Origem</dt>
                    <dd>{t.aiGenerated ? "Sugerida pela IA" : "Criada à mão"}</dd>
                  </div>
                </dl>
                <div className="flex flex-wrap items-center gap-2">
                  {t.evidence.length ? <Evidence snapshot={t.evidence} /> : null}
                  {canEdit && t.status === "awaiting_confirmation" ? (
                    <>
                      <Button size="sm" disabled={pending} onClick={() => act(() => updateTask(meetingId, t.id, { status: "todo" }), "Tarefa confirmada.")}>
                        <Check aria-hidden /> Confirmar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={pending}
                        onClick={() => act(() => updateTask(meetingId, t.id, { status: "canceled" }), "Sugestão descartada.")}
                      >
                        Descartar
                      </Button>
                    </>
                  ) : null}
                  {canEdit && t.status !== "awaiting_confirmation" && t.status !== "done" ? (
                    <Button size="sm" variant="outline" disabled={pending} onClick={() => act(() => updateTask(meetingId, t.id, { status: "done" }), "Concluída.")}>
                      <Check aria-hidden /> Concluir
                    </Button>
                  ) : null}
                  {canEdit ? (
                    <Button size="sm" variant="ghost" onClick={() => setEditing(t)}>
                      <Pencil aria-hidden /> Editar
                    </Button>
                  ) : null}
                  {canEdit && !t.aiGenerated ? (
                    <Button size="icon-sm" variant="ghost" aria-label="Excluir tarefa" onClick={() => act(() => deleteTask(meetingId, t.id), "Tarefa excluída.")}>
                      <Trash2 aria-hidden />
                    </Button>
                  ) : null}
                  {t.history.length ? (
                    <button
                      type="button"
                      className="text-muted-foreground ml-auto inline-flex items-center gap-1 text-xs hover:underline"
                      onClick={() => setOpen(open === t.id ? null : t.id)}
                      aria-expanded={open === t.id}
                    >
                      Histórico ({t.history.length}) <ChevronDown className={cn("size-3.5 transition-transform", open === t.id && "rotate-180")} aria-hidden />
                    </button>
                  ) : null}
                </div>
                {open === t.id ? (
                  <ul className="bg-muted/50 space-y-1 rounded-xl p-3 text-xs">
                    {t.history.map((h, i) => (
                      <li key={i}>
                        {fmtDateTime.format(new Date(h.createdAt))} · {TASK_FIELD_LABEL[h.field] ?? h.field}:{" "}
                        {h.field === "status"
                          ? `${TASK_STATUS[h.oldValue ?? ""]?.label ?? h.oldValue ?? "—"} → ${TASK_STATUS[h.newValue ?? ""]?.label ?? h.newValue ?? "—"}`
                          : `${h.oldValue ?? "—"} → ${h.newValue ?? "—"}`}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {editing ? <TaskDialog task={editing === "new" ? null : editing} onClose={() => setEditing(null)} timeZone={timeZone} /> : null}
    </div>
  );
}
