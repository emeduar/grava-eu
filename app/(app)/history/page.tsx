import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, CirclePlus, History, PencilLine, ShieldCheck, Trash2, type LucideIcon } from "lucide-react";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionBoundary } from "@/components/ui/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import {
  groupHistoryByDay,
  HISTORY_FILTER_LABEL,
  HISTORY_FILTERS,
  HISTORY_KIND_LABEL,
  parseHistoryFilter,
  type HistoryFilter,
  type HistoryKind,
} from "@/lib/audit/catalog";
import { getCurrentUser } from "@/lib/auth/session";
import { getHistory } from "@/lib/data/history";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Histórico" };

const KIND_STYLE: Record<HistoryKind, { icon: LucideIcon; badge: "accent" | "default" | "record" | "outline"; dot: string }> = {
  created: { icon: CirclePlus, badge: "accent", dot: "bg-accent text-accent-foreground" },
  changed: { icon: PencilLine, badge: "default", dot: "bg-secondary text-secondary-foreground" },
  deleted: { icon: Trash2, badge: "record", dot: "bg-record/12 text-record" },
  access: { icon: ShieldCheck, badge: "outline", dot: "bg-muted text-muted-foreground" },
  other: { icon: History, badge: "outline", dot: "bg-muted text-muted-foreground" },
};

export default function HistoryPage(props: PageProps<"/history">) {
  return (
    <>
      <PageHeader title="Histórico" description="Tudo o que você criou, alterou e excluiu no Grava Eu, com data e hora." />
      <SectionBoundary label="seu histórico">
        <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
          <HistoryContent searchParams={props.searchParams} />
        </Suspense>
      </SectionBoundary>
    </>
  );
}

function hrefFor(filter: HistoryFilter, page = 1) {
  const q = new URLSearchParams();
  if (filter !== "all") q.set("filtro", filter);
  if (page > 1) q.set("pagina", String(page));
  const s = q.toString();
  return s ? `/history?${s}` : "/history";
}

async function HistoryContent({ searchParams }: { searchParams: PageProps<"/history">["searchParams"] }) {
  const params = await searchParams;
  const filter = parseHistoryFilter(params.filtro);
  const page = Number(Array.isArray(params.pagina) ? params.pagina[0] : params.pagina) || 1;
  const user = await getCurrentUser();
  const history = await getHistory(user, filter, page);
  const days = groupHistoryByDay(history.items, user.timezone);
  const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: user.timezone });

  return (
    <div className="space-y-5">
      <nav aria-label="Filtrar histórico" className="flex flex-wrap gap-2">
        {HISTORY_FILTERS.map((f) => (
          <Link
            key={f}
            href={hrefFor(f)}
            aria-current={f === filter ? "page" : undefined}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
              f === filter ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
            )}
          >
            {HISTORY_FILTER_LABEL[f]}
          </Link>
        ))}
        <span className="self-center text-sm text-muted-foreground" data-testid="history-total">
          {history.total === 1 ? "1 registro" : `${history.total} registros`}
        </span>
      </nav>

      {history.items.length === 0 ? (
        <EmptyState
          icon={History}
          title={filter === "deleted" ? "Nenhuma exclusão registrada" : filter === "changed" ? "Nenhuma alteração registrada" : "Nada registrado ainda"}
          description="Quando você renomear, mover, editar ou excluir algo, o registro aparece aqui."
        />
      ) : (
        days.map((day) => (
          <section key={day.key} aria-labelledby={`dia-${day.key}`} className="space-y-2">
            <h2 id={`dia-${day.key}`} className="text-sm font-semibold text-muted-foreground">
              {day.label}
            </h2>
            <ol className="divide-y rounded-2xl border bg-card shadow-soft">
              {day.items.map((item) => {
                const style = KIND_STYLE[item.kind];
                const Icon = style.icon;
                return (
                  <li key={item.id} className="flex items-start gap-3 p-4" data-kind={item.kind}>
                    <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", style.dot)}>
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-medium break-words">
                        {item.href ? (
                          <Link href={item.href} className="hover:underline">
                            {item.text}
                          </Link>
                        ) : (
                          item.text
                        )}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
                        <time dateTime={item.at}>{time.format(new Date(item.at))}</time>
                        <Badge variant={style.badge}>{HISTORY_KIND_LABEL[item.kind]}</Badge>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        ))
      )}

      {history.pages > 1 ? (
        <nav aria-label="Páginas do histórico" className="flex items-center justify-between gap-3 text-sm">
          {history.page > 1 ? (
            <Link href={hrefFor(filter, history.page - 1)} className="inline-flex items-center gap-1 rounded-lg px-3 py-2 hover:bg-muted">
              <ChevronLeft className="size-4" aria-hidden /> Mais recentes
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">
            Página {history.page} de {history.pages}
          </span>
          {history.page < history.pages ? (
            <Link href={hrefFor(filter, history.page + 1)} className="inline-flex items-center gap-1 rounded-lg px-3 py-2 hover:bg-muted">
              Mais antigos <ChevronRight className="size-4" aria-hidden />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
