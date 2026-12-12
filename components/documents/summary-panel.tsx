"use client";

import { Copy, RefreshCw, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { requestAnalysis } from "@/lib/actions/documents";
import { MINUTES_TEMPLATES, NAO_DEFINIDO, type MeetingAnalysis } from "@/lib/ai/schema";
import { errorMessage, useDocs } from "./context";
import { Evidence } from "./evidence";

type Item = { descricao: string; evidencias: string[] };

function Section({ title, children, empty }: { title: string; children: React.ReactNode; empty?: boolean }) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      {empty ? <p className="text-muted-foreground text-sm">Nada mencionado na conversa.</p> : children}
    </section>
  );
}

function ItemList({ items }: { items: Item[] }) {
  return (
    <ul className="space-y-2">
      {items.map((it, i) => (
        <li key={i} className="flex flex-col gap-0.5 text-[15px]">
          <span>{it.descricao}</span>
          <Evidence ids={it.evidencias} className="self-start" />
        </li>
      ))}
    </ul>
  );
}

export function RegenerateControl({ compact }: { compact?: boolean }) {
  const { meetingId, docs, canEdit } = useDocs();
  const router = useRouter();
  const [template, setTemplate] = useState(docs.minutes?.template ?? docs.summary?.template ?? "formal");
  const [pending, start] = useTransition();
  if (!canEdit || !docs.transcript) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="tpl" className="text-sm font-medium">
        Modelo de ata
      </label>
      <Select id="tpl" value={template} onChange={(e) => setTemplate(e.target.value)} className="h-9 w-auto min-w-48">
        {Object.entries(MINUTES_TEMPLATES).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </Select>
      <Button
        size="sm"
        variant={compact ? "outline" : "default"}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await requestAnalysis(meetingId, template);
            if (!res.ok) toast.error(errorMessage(res.error));
            else {
              toast.success("Pedido enviado. O resumo, a ata e o plano serão gerados de novo.");
              router.refresh();
            }
          })
        }
      >
        {docs.summary ? <RefreshCw aria-hidden /> : <Sparkles aria-hidden />} {docs.summary ? "Gerar de novo" : "Gerar documentos"}
      </Button>
    </div>
  );
}

export function SummaryPanel({ waiting }: { waiting: React.ReactNode }) {
  const { docs } = useDocs();
  const s = docs.summary;
  if (!s) return <>{waiting}</>;
  const a: MeetingAnalysis = s.content;
  const decisions = a.decisoes.filter((d) => d.tipo === "decisao");
  const suggestions = a.decisoes.filter((d) => d.tipo === "sugestao");

  return (
    <div className="space-y-5">
      {s.needsReview ? (
        <Alert variant="warning">
          <p>
            Participantes foram corrigidos depois deste resumo. Os nomes no texto podem estar desatualizados.{" "}
            <strong>Gere de novo</strong> para atualizar.
          </p>
        </Alert>
      ) : null}

      <section className="bg-card shadow-soft space-y-5 rounded-2xl border p-5">
        <div className="space-y-2">
          <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Resumo rápido</p>
          <p className="text-lg leading-snug font-medium">{a.resumo_rapido}</p>
        </div>
        <Section title="Resumo executivo">
          <p className="text-[15px] leading-relaxed">{a.resumo_executivo}</p>
        </Section>
        <details className="group">
          <summary className="cursor-pointer font-semibold">Resumo detalhado</summary>
          <div className="mt-2 space-y-2 text-[15px] leading-relaxed">
            {a.resumo_detalhado.split(/\n{2,}/).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </details>
        <div className="flex flex-wrap gap-1.5">
          {[...a.palavras_chave, ...a.categorias, ...a.etiquetas].slice(0, 16).map((k, i) => (
            <Badge key={`${k}-${i}`} variant="outline">
              {k}
            </Badge>
          ))}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="bg-card shadow-soft space-y-5 rounded-2xl border p-5">
          <Section title="Principais assuntos" empty={a.principais_assuntos.length === 0}>
            <ul className="space-y-2">
              {a.principais_assuntos.map((t, i) => (
                <li key={i} className="text-[15px]">
                  <p className="font-medium">{t.titulo}</p>
                  <p className="text-muted-foreground">{t.descricao}</p>
                  <Evidence ids={t.evidencias} />
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Decisões tomadas" empty={decisions.length === 0}>
            <ItemList items={decisions} />
          </Section>
          {suggestions.length ? (
            <Section title="Sugestões (ainda não decididas)">
              <ItemList items={suggestions} />
            </Section>
          ) : null}
          <Section title="Pendências" empty={a.pendencias.length === 0}>
            <ItemList items={a.pendencias} />
          </Section>
          <Section title="Próximos passos" empty={a.proximos_passos.length === 0}>
            <ItemList items={a.proximos_passos} />
          </Section>
        </section>

        <section className="bg-card shadow-soft space-y-5 rounded-2xl border p-5">
          <Section title="Riscos mencionados" empty={a.riscos.length === 0}>
            <ItemList items={a.riscos} />
          </Section>
          <Section title="Oportunidades" empty={a.oportunidades.length === 0}>
            <ItemList items={a.oportunidades} />
          </Section>
          <Section title="Perguntas sem resposta" empty={a.perguntas_sem_resposta.length === 0}>
            <ItemList items={a.perguntas_sem_resposta} />
          </Section>
          <Section title="Valores financeiros" empty={a.valores_financeiros.length === 0}>
            <ul className="space-y-2">
              {a.valores_financeiros.map((v, i) => (
                <li key={i} className="text-[15px]">
                  <span className="font-semibold">{v.valor}</span> — {v.contexto}
                  <br />
                  <Evidence ids={v.evidencias} />
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Compromissos assumidos" empty={a.compromissos.length === 0}>
            <ul className="space-y-2">
              {a.compromissos.map((c, i) => (
                <li key={i} className="text-[15px]">
                  {c.descricao} <span className="text-muted-foreground">({c.pessoa ?? NAO_DEFINIDO})</span>
                  <br />
                  <Evidence ids={c.evidencias} />
                </li>
              ))}
            </ul>
          </Section>
          {a.contradicoes.length || a.informacoes_incompletas.length ? (
            <Section title="Para confirmar">
              <ItemList items={[...a.informacoes_incompletas, ...a.contradicoes]} />
            </Section>
          ) : null}
          <Section title="Próxima reunião">
            <p className="text-[15px]">
              {a.proxima_reuniao.sugestao ?? NAO_DEFINIDO}
              {a.proxima_reuniao.data_texto ? ` · ${a.proxima_reuniao.data_texto}` : ""}
            </p>
          </Section>
        </section>
      </div>

      {a.plano_5w2h.length ? (
        <section className="bg-card shadow-soft space-y-3 rounded-2xl border p-5">
          <h3 className="font-semibold">Plano 5W2H</h3>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-muted/70">
                <tr>
                  {["O quê", "Por quê", "Onde", "Quando", "Quem", "Como", "Quanto"].map((h) => (
                    <th key={h} className="px-3 py-2 font-semibold" scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {a.plano_5w2h.map((r, i) => (
                  <tr key={i} className="border-t align-top">
                    {[r.what, r.why, r.where, r.when, r.who, r.how, r.how_much].map((v, k) => (
                      <td key={k} className={v ? "px-3 py-2" : "text-muted-foreground px-3 py-2"}>
                        {v ?? NAO_DEFINIDO}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="bg-card shadow-soft space-y-3 rounded-2xl border p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">Rascunho de e-mail</h3>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              navigator.clipboard
                .writeText(`${a.rascunho_email.assunto}\n\n${a.rascunho_email.corpo}`)
                .then(() => toast.success("E-mail copiado."));
            }}
          >
            <Copy aria-hidden /> Copiar
          </Button>
        </div>
        <p className="text-sm">
          <span className="text-muted-foreground">Assunto:</span> {a.rascunho_email.assunto}
        </p>
        <p className="bg-muted/50 rounded-xl p-3 text-sm whitespace-pre-line">{a.rascunho_email.corpo}</p>
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-xs">
          Gerado por {s.isTest ? "simulador de teste" : s.model} em{" "}
          {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(s.createdAt))} ·
          versão {s.version}. A IA pode errar: confira as evidências.
        </p>
        <RegenerateControl compact />
      </div>
    </div>
  );
}
