import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { MarkdownView } from "@/components/documents/markdown-view";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { NAO_DEFINIDO } from "@/lib/ai/schema";
import { formatClock } from "@/lib/audio/recorder";
import { createClient } from "@/lib/supabase/server";
import { TASK_STATUS } from "@/lib/task-status";

export const metadata: Metadata = { title: "Conversa compartilhada", robots: { index: false, follow: false } };

type Shared = {
  title: string;
  started_at: string;
  duration_seconds: number | null;
  expires_at: string;
  minutes: {
    number: string;
    content_md: string | null;
    version: number;
    approved: boolean;
    is_test: boolean;
    header: string | null;
    footer: string | null;
  } | null;
  summary: { resumo_executivo: string | null; is_test: boolean } | null;
  tasks: { title: string; assignee: string | null; due_at: string | null; due_text: string | null; status: string }[];
  transcript: { start: number; speaker: string | null; text: string }[] | null;
};

/** Página pública de um link de compartilhamento: só leitura, sem login. */
export default function SharedPage({ params }: PageProps<"/s/[token]">) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 md:py-12">
      <Logo />
      <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
        <SharedContent params={params} />
      </Suspense>
    </div>
  );
}

async function SharedContent({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{48}$/.test(token)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_shared_meeting", { p_token: token });
  const s = data as unknown as Shared | null;
  if (!s) {
    return (
      <Alert variant="warning">
        <p>Este link não existe mais ou expirou. Peça um novo link para quem compartilhou.</p>
      </Alert>
    );
  }
  const tz = "America/Sao_Paulo";
  const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short", timeZone: tz }).format(new Date(s.started_at));
  const isTest = Boolean(s.minutes?.is_test || s.summary?.is_test);
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-muted-foreground text-sm">Compartilhado com você · somente leitura</p>
        <h1 className="text-2xl font-semibold tracking-tight">{s.title}</h1>
        <p className="text-muted-foreground">{date}</p>
      </div>
      {isTest ? (
        <Alert variant="warning">
          <p>
            <strong>Dados de TESTE:</strong> gerados por simulador, não correspondem a uma conversa real.
          </p>
        </Alert>
      ) : null}
      {s.summary?.resumo_executivo ? (
        <section className="bg-card shadow-soft space-y-2 rounded-2xl border p-5">
          <h2 className="font-semibold">Resumo</h2>
          <p className="leading-relaxed">{s.summary.resumo_executivo}</p>
        </section>
      ) : null}
      {s.minutes?.content_md ? (
        <section className="bg-card shadow-soft space-y-4 rounded-2xl border p-5 md:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {s.minutes.approved ? <Badge variant="accent">Ata aprovada</Badge> : <Badge variant="warning">Rascunho</Badge>}
            <div className="flex flex-wrap gap-1.5">
              {(["pdf", "docx", "md"] as const).map((f) => (
                <Button key={f} asChild size="sm" variant="outline">
                  <a href={`/s/${token}/export?format=${f}`} download>
                    <Download aria-hidden /> {f === "md" ? "Markdown" : f.toUpperCase()}
                  </a>
                </Button>
              ))}
            </div>
          </div>
          <MarkdownView markdown={s.minutes.content_md} />
        </section>
      ) : null}
      {s.tasks.length ? (
        <section className="bg-card shadow-soft space-y-3 rounded-2xl border p-5">
          <h2 className="font-semibold">Plano de ação</h2>
          <ul className="divide-y">
            {s.tasks.map((t, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="font-medium">{t.title}</span>
                <span className="text-muted-foreground">
                  {t.assignee ?? NAO_DEFINIDO} ·{" "}
                  {t.due_at
                    ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: tz }).format(new Date(t.due_at))
                    : NAO_DEFINIDO}{" "}
                  · {TASK_STATUS[t.status]?.label ?? t.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {s.transcript?.length ? (
        <section className="bg-card shadow-soft space-y-3 rounded-2xl border p-5">
          <h2 className="font-semibold">Transcrição</h2>
          <ol className="space-y-3">
            {s.transcript.map((seg, i) => (
              <li key={i} className="text-[15px]">
                <span className="font-semibold">{seg.speaker ?? "—"}</span>{" "}
                <span className="text-muted-foreground font-mono text-xs">{formatClock(Number(seg.start))}</span>
                <p>{seg.text}</p>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <p className="text-muted-foreground text-center text-xs">
        Link válido até{" "}
        {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: tz }).format(new Date(s.expires_at))}
      </p>
    </div>
  );
}
