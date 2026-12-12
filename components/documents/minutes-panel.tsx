"use client";

import { diffLines } from "diff";
import {
  Bold,
  CheckCircle2,
  Download,
  FileText,
  Heading2,
  History,
  List,
  PenLine,
  Settings2,
  Signature,
  Table,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  approveMinutes,
  loadMinutesVersion,
  restoreMinutesVersion,
  saveMinutes,
  updateMinutesSettings,
} from "@/lib/actions/documents";
import { MINUTES_TEMPLATES } from "@/lib/ai/schema";
import { cn } from "@/lib/utils";
import { MarkdownView } from "./markdown-view";
import { errorMessage, useDocs } from "./context";
import { RegenerateControl } from "./summary-panel";

const SOURCE_LABEL: Record<string, string> = {
  ai: "Gerada pela IA",
  user: "Editada",
  speaker_update: "Participantes atualizados",
  restore: "Restaurada",
};

export function ExportButtons({ doc, version, label = true }: { doc: "minutes" | "summary"; version?: number; label?: boolean }) {
  const { meetingId } = useDocs();
  const base = `/meetings/${meetingId}/export?doc=${doc}${version ? `&version=${version}` : ""}`;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {label ? <span className="text-muted-foreground mr-1 text-sm">Exportar:</span> : null}
      {(
        [
          ["pdf", "PDF"],
          ["docx", "Word (DOCX)"],
          ["md", "Markdown"],
        ] as const
      ).map(([f, l]) => (
        <Button key={f} asChild size="sm" variant="outline">
          <a href={`${base}&format=${f}`} download>
            <Download aria-hidden /> {l}
          </a>
        </Button>
      ))}
    </div>
  );
}

/** Editor simples: Markdown com botões de formatação e pré-visualização ao lado. */
function Editor({ initial, onCancel, onSave, pending }: { initial: string; onCancel: () => void; onSave: (v: string, note: string) => void; pending: boolean }) {
  const [value, setValue] = useState(initial);
  const [note, setNote] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  function insert(before: string, after = "", placeholder = "") {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = value.slice(a, b) || placeholder;
    const next = value.slice(0, a) + before + sel + after + value.slice(b);
    setValue(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + before.length, a + before.length + sel.length);
    });
  }

  const tools = [
    { icon: Bold, label: "Negrito", on: () => insert("**", "**", "texto") },
    { icon: Heading2, label: "Título de seção", on: () => insert("\n## ", "\n", "Nova seção") },
    { icon: List, label: "Lista", on: () => insert("\n- ", "", "item") },
    {
      icon: Table,
      label: "Inserir tabela",
      on: () => insert("\n\n| Atividade | Responsável | Prazo |\n|---|---|---|\n| ", " | Não definido | Não definido |\n", "Nova atividade"),
    },
    {
      icon: Signature,
      label: "Campo de assinatura",
      on: () => insert("\n\n______________________________\n", "\n", "Nome"),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1" role="toolbar" aria-label="Formatação">
        {/* eslint-disable-next-line react-hooks/refs -- os botões só usam o ref no clique */}
        {tools.map((t) => (
          <Button key={t.label} type="button" size="sm" variant="ghost" onClick={() => t.on()} title={t.label}>
            <t.icon aria-hidden /> <span className="hidden sm:inline">{t.label}</span>
          </Button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <Label htmlFor="minutes-editor" className="sr-only">
            Texto da ata
          </Label>
          <Textarea
            id="minutes-editor"
            ref={ref}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="min-h-[55vh] font-mono text-[13px] leading-relaxed"
            spellCheck
            lang="pt-BR"
          />
        </div>
        <div className="hidden max-h-[60vh] overflow-y-auto rounded-xl border p-4 lg:block" aria-label="Pré-visualização">
          <MarkdownView markdown={value} />
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          placeholder="O que mudou? (opcional)"
          aria-label="Descrição da alteração"
          className="sm:max-w-sm"
        />
        <div className="flex gap-2 sm:ml-auto">
          <Button variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
          <Button disabled={pending || !value.trim() || value === initial} onClick={() => onSave(value, note)}>
            Salvar nova versão
          </Button>
        </div>
      </div>
    </div>
  );
}

function VersionsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { meetingId, docs, canEdit } = useDocs();
  const router = useRouter();
  const m = docs.minutes!;
  const [view, setView] = useState<{ version: number; content: string; mode: "view" | "diff" } | null>(null);
  const [pending, start] = useTransition();
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

  function open_(version: number, mode: "view" | "diff") {
    start(async () => {
      const res = await loadMinutesVersion(meetingId, m.id, version);
      if (res.ok && res.data) setView({ version, content: res.data, mode });
      else toast.error("Não foi possível abrir esta versão.");
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) setView(null); }}>
      <DialogContent title={view ? `Versão ${view.version}` : "Versões da ata"} className="md:max-w-3xl">
        {view ? (
          <div className="space-y-3">
            <Button size="sm" variant="ghost" onClick={() => setView(null)}>
              ← Voltar às versões
            </Button>
            {view.mode === "diff" ? (
              <>
                <p className="text-muted-foreground text-sm">
                  Comparando a versão {view.version} com a atual (v{m.currentVersion}).{" "}
                  <span className="bg-record/15 rounded px-1">removido</span>{" "}
                  <span className="bg-success/20 rounded px-1">adicionado</span>
                </p>
                <pre className="max-h-[60vh] overflow-auto rounded-xl border p-3 text-[13px] leading-relaxed whitespace-pre-wrap">
                  {diffLines(view.content, m.content).map((p, i) => (
                    <span
                      key={i}
                      className={cn(p.added && "bg-success/20 block", p.removed && "bg-record/15 block line-through decoration-record/60")}
                    >
                      {p.value}
                    </span>
                  ))}
                </pre>
              </>
            ) : (
              <div className="max-h-[60vh] overflow-y-auto rounded-xl border p-4">
                <MarkdownView markdown={view.content} />
              </div>
            )}
            <div className="flex flex-wrap justify-between gap-2">
              <ExportButtons doc="minutes" version={view.version} />
              {canEdit && view.version !== m.currentVersion ? (
                <Button
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const res = await restoreMinutesVersion(meetingId, m.id, view.version);
                      if (!res.ok) toast.error(errorMessage(res.error));
                      else {
                        toast.success(`Versão ${view.version} restaurada como rascunho.`);
                        setView(null);
                        onOpenChange(false);
                        router.refresh();
                      }
                    })
                  }
                >
                  Restaurar esta versão
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <ol className="space-y-2">
            {m.versions.map((v) => (
              <li key={v.version} className="flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm">
                <span className="font-semibold">v{v.version}</span>
                <span>{SOURCE_LABEL[v.source] ?? v.source}</span>
                {v.version === m.approvedVersion ? <Badge variant="accent">Aprovada</Badge> : null}
                {v.version === m.currentVersion ? <Badge variant="outline">Atual</Badge> : null}
                <span className="text-muted-foreground w-full text-xs">
                  {fmt.format(new Date(v.createdAt))}
                  {v.authorName ? ` · ${v.authorName}` : ""}
                  {v.note ? ` · ${v.note}` : ""}
                </span>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => open_(v.version, "view")}>
                    Ver
                  </Button>
                  {v.version !== m.currentVersion ? (
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => open_(v.version, "diff")}>
                      Comparar com a atual
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { meetingId, docs } = useDocs();
  const router = useRouter();
  const m = docs.minutes!;
  const [header, setHeader] = useState(m.headerText ?? "");
  const [footer, setFooter] = useState(m.footerText ?? "");
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Cabeçalho e rodapé" description="Aparecem em todas as páginas do PDF e do Word.">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="hdr">Cabeçalho</Label>
            <Input id="hdr" value={header} maxLength={200} placeholder="Ex.: Empresa XYZ · Diretoria" onChange={(e) => setHeader(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ftr">Rodapé</Label>
            <Input id="ftr" value={footer} maxLength={200} placeholder="Ex.: Documento confidencial" onChange={(e) => setFooter(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await updateMinutesSettings(meetingId, m.id, header, footer);
                  if (!res.ok) toast.error(errorMessage(res.error));
                  else {
                    toast.success("Salvo.");
                    onOpenChange(false);
                    router.refresh();
                  }
                })
              }
            >
              Salvar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function MinutesPanel({ waiting, shareButton }: { waiting: React.ReactNode; shareButton: React.ReactNode }) {
  const { meetingId, docs, canEdit } = useDocs();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [versions, setVersions] = useState(false);
  const [settings, setSettings] = useState(false);
  const [pending, start] = useTransition();
  const m = docs.minutes;
  if (!m) return <>{waiting}</>;

  const approvedCurrent = m.status === "approved";
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

  return (
    <div className="space-y-4">
      <div className="bg-card shadow-soft flex flex-col gap-3 rounded-2xl border p-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <FileText className="text-primary size-5 dark:text-accent" aria-hidden />
          <span className="font-semibold">Ata nº {m.number}</span>
          {approvedCurrent ? (
            <Badge variant="accent">Aprovada · v{m.approvedVersion}</Badge>
          ) : (
            <Badge variant="warning">Rascunho · v{m.currentVersion}</Badge>
          )}
          {!approvedCurrent && m.approvedVersion ? <Badge variant="outline">Aprovada: v{m.approvedVersion}</Badge> : null}
          <span className="text-muted-foreground text-sm">{MINUTES_TEMPLATES[m.template as keyof typeof MINUTES_TEMPLATES] ?? m.template}</span>
        </div>
        {!editing ? (
          <div className="flex flex-wrap gap-2">
            {canEdit ? (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                <PenLine aria-hidden /> Editar
              </Button>
            ) : null}
            {canEdit && !approvedCurrent ? (
              <Button
                size="sm"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const res = await approveMinutes(meetingId, m.id);
                    if (!res.ok) toast.error(errorMessage(res.error));
                    else {
                      toast.success("Ata aprovada.");
                      router.refresh();
                    }
                  })
                }
              >
                <CheckCircle2 aria-hidden /> Aprovar
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => setVersions(true)}>
              <History aria-hidden /> Versões ({m.versions.length})
            </Button>
            {canEdit ? (
              <Button size="sm" variant="ghost" onClick={() => setSettings(true)}>
                <Settings2 aria-hidden /> Cabeçalho
              </Button>
            ) : null}
            {shareButton}
          </div>
        ) : null}
      </div>

      {m.needsReview ? (
        <Alert variant="warning">
          <p>
            Participantes foram corrigidos depois que esta ata foi aprovada. A versão aprovada foi preservada; revise e, se
            precisar, edite ou gere de novo.
          </p>
        </Alert>
      ) : null}
      {!approvedCurrent && m.approvedVersion ? (
        <Alert>
          <p>
            Você está vendo um rascunho mais novo. A versão aprovada (v{m.approvedVersion}
            {m.approvedAt ? `, ${fmt.format(new Date(m.approvedAt))}` : ""}) continua guardada em Versões.
          </p>
        </Alert>
      ) : null}

      <div className="bg-card shadow-soft rounded-2xl border p-5 md:p-8">
        {editing ? (
          <Editor
            initial={m.content}
            pending={pending}
            onCancel={() => setEditing(false)}
            onSave={(v, note) =>
              start(async () => {
                const res = await saveMinutes(meetingId, m.id, v, note);
                if (!res.ok) toast.error(errorMessage(res.error));
                else {
                  toast.success("Nova versão salva como rascunho.");
                  setEditing(false);
                  router.refresh();
                }
              })
            }
          />
        ) : (
          <>
            {m.headerText ? <p className="text-muted-foreground mb-4 text-right text-xs">{m.headerText}</p> : null}
            <MarkdownView markdown={m.content} className="mx-auto max-w-3xl" />
            {m.footerText ? <p className="text-muted-foreground mt-6 border-t pt-3 text-xs">{m.footerText}</p> : null}
          </>
        )}
      </div>

      {!editing ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <ExportButtons doc="minutes" />
          <RegenerateControl compact />
        </div>
      ) : null}
      <VersionsDialog open={versions} onOpenChange={setVersions} />
      {settings ? <SettingsDialog open={settings} onOpenChange={setSettings} /> : null}
    </div>
  );
}
