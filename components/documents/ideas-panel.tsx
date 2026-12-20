"use client";

import { ArrowRight, Copy, Lightbulb, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { requestAnalysis } from "@/lib/actions/documents";
import { groupIdeasByTheme, isStoredIdeas, renderIdeasMarkdown } from "@/lib/ai/ideas";
import { Evidence } from "./evidence";
import { useDocs } from "./context";

/** Botão "Organizar de novo" do modo Ideias (sem escolha de modelo de ata). */
export function RegenerateIdeas() {
  const { meetingId, docs, canEdit } = useDocs();
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!canEdit || !docs.transcript) return null;
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await requestAnalysis(meetingId);
          if (!res.ok) toast.error("Não foi possível pedir agora. Tente de novo.");
          else {
            toast.success("Pedido enviado. As ideias serão organizadas de novo.");
            router.refresh();
          }
        })
      }
    >
      <RefreshCw aria-hidden /> {docs.summary ? "Organizar de novo" : "Organizar ideias"}
    </Button>
  );
}

/** Resultado do modo Ideias: ideias agrupadas por tema, com evidência no áudio. */
export function IdeasPanel({ waiting }: { waiting: React.ReactNode }) {
  const { docs } = useDocs();
  const content = docs.summary?.content as unknown;
  if (!docs.summary || !isStoredIdeas(content)) return <>{waiting}</>;
  const groups = groupIdeasByTheme(content);

  async function copy() {
    try {
      await navigator.clipboard.writeText(renderIdeasMarkdown(content as never, { isTest: docs.summary?.isTest }));
      toast.success("Ideias copiadas.");
    } catch {
      toast.error("Não foi possível copiar.");
    }
  }

  return (
    <div className="space-y-5">
      <section className="bg-card shadow-soft space-y-3 rounded-2xl border p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              {content.ideias.length} {content.ideias.length === 1 ? "ideia" : "ideias"}
              {groups.length > 1 ? ` em ${groups.length} temas` : ""}
            </p>
            <p className="text-lg leading-snug font-medium">{content.resumo}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={copy}>
              <Copy aria-hidden /> Copiar
            </Button>
            <RegenerateIdeas />
          </div>
        </div>
      </section>

      {groups.length === 0 ? (
        <section className="bg-card shadow-soft rounded-2xl border p-5 text-center">
          <p className="text-muted-foreground text-sm">Nenhuma ideia encontrada nesta gravação.</p>
        </section>
      ) : (
        groups.map((g) => (
          <section
            key={g.tema}
            aria-label={`Tema ${g.tema}`}
            className="bg-card shadow-soft space-y-3 rounded-2xl border p-5"
          >
            <h2 className="flex items-center gap-2 font-semibold">
              <Lightbulb className="text-primary dark:text-accent size-5" aria-hidden /> {g.tema}
              <span className="text-muted-foreground text-sm font-normal">({g.ideias.length})</span>
            </h2>
            <ul className="space-y-3">
              {g.ideias.map((i, n) => (
                <li key={`${i.titulo}-${n}`} className="bg-muted/50 space-y-1.5 rounded-xl p-3">
                  <p className="font-medium">{i.titulo}</p>
                  <p className="text-[15px] leading-relaxed">{i.descricao}</p>
                  {i.proximo_passo ? (
                    <p className="flex items-start gap-1.5 text-sm">
                      <ArrowRight className="text-primary dark:text-accent mt-0.5 size-4 shrink-0" aria-hidden />
                      <span>
                        <span className="font-medium">Próximo passo:</span> {i.proximo_passo}
                      </span>
                    </p>
                  ) : null}
                  <Evidence ids={i.evidencias} className="-ml-1.5" />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
