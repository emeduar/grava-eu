import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, Search } from "lucide-react";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { SectionBoundary } from "@/components/ui/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/session";
import { ADMIN_PAGE_SIZE, getAdminOverview, listAdminUsers } from "@/lib/data/admin";
import { formatBytes, formatMinutes } from "@/lib/format";

export const metadata: Metadata = { title: "Administração" };

export default function AdminPage(props: PageProps<"/admin">) {
  return (
    <>
      <PageHeader title="Administração" description="Quantas pessoas usam o Grava Eu, quem são e quanto usam." />
      <SectionBoundary label="o painel de administração">
        <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
          <AdminContent searchParams={props.searchParams} />
        </Suspense>
      </SectionBoundary>
    </>
  );
}

function dateBr(iso: string | null, timeZone: string) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).format(new Date(iso));
}

async function AdminContent({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  const user = await getCurrentUser();
  if (!user.isPlatformAdmin) notFound();

  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const pageNum = Math.max(1, Number.parseInt(typeof sp.pagina === "string" ? sp.pagina : "1", 10) || 1);
  const [o, list] = await Promise.all([
    getAdminOverview(user),
    listAdminUsers(user, { search: q, limit: ADMIN_PAGE_SIZE, offset: (pageNum - 1) * ADMIN_PAGE_SIZE }),
  ]);
  const pages = Math.max(1, Math.ceil(list.total / ADMIN_PAGE_SIZE));
  const link = (p: number) => `/admin?${new URLSearchParams({ ...(q ? { q } : {}), pagina: String(p) })}`;

  const cards = [
    { label: "Usuários", value: o.users.toLocaleString("pt-BR"), hint: `+${o.users_7d} em 7 dias · +${o.users_30d} em 30 dias` },
    { label: "Ativos em 30 dias", value: o.active_30d.toLocaleString("pt-BR"), hint: "entraram na conta" },
    { label: "Conversas", value: o.meetings.toLocaleString("pt-BR"), hint: `+${o.meetings_30d} em 30 dias` },
    { label: "Tempo gravado", value: formatMinutes(o.seconds), hint: `${formatBytes(o.storage_bytes)} guardados` },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardContent className="space-y-1 p-4">
              <p className="text-muted-foreground text-[13px]">{c.label}</p>
              <p className="text-2xl font-semibold tabular-nums">{c.value}</p>
              <p className="text-muted-foreground text-xs">{c.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <form action="/admin" className="flex min-w-0 flex-1 gap-2" role="search">
          <label htmlFor="busca-usuarios" className="sr-only">
            Buscar usuários
          </label>
          <Input id="busca-usuarios" name="q" defaultValue={q} placeholder="Nome, e-mail, empresa, cargo ou cidade" className="min-w-0" />
          <Button type="submit" variant="outline">
            <Search aria-hidden /> Buscar
          </Button>
        </form>
        <Button asChild variant="outline">
          <a href={`/admin/exportar${q ? `?q=${encodeURIComponent(q)}` : ""}`} download>
            <Download aria-hidden /> Baixar planilha
          </a>
        </Button>
      </div>

      <p className="text-muted-foreground text-[13px]" aria-live="polite">
        {list.total.toLocaleString("pt-BR")} {list.total === 1 ? "usuário" : "usuários"}
        {q ? ` para “${q}”` : ""}
      </p>

      {list.rows.length === 0 ? (
        <EmptyState icon={Search} title="Ninguém encontrado" description="Tente outro nome, e-mail ou cidade." />
      ) : (
        <ul className="bg-card shadow-soft divide-y rounded-2xl border">
          {list.rows.map((r) => {
            const place = r.city ?? r.last_recording_city;
            return (
              <li key={r.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{r.full_name ?? r.display_name ?? "Sem nome"}</p>
                    <p className="text-muted-foreground truncate text-[13px]">{r.email}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {r.is_admin ? <Badge>Admin</Badge> : null}
                    <Badge variant="outline">{r.plan ?? "Sem plano"}</Badge>
                  </div>
                </div>
                <dl className="text-muted-foreground grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] sm:grid-cols-4">
                  <div>
                    <dt className="sr-only">Cargo e empresa</dt>
                    <dd className="truncate">{[r.job_title, r.company].filter(Boolean).join(" · ") || "Cargo não informado"}</dd>
                  </div>
                  <div>
                    <dt className="sr-only">Cidade</dt>
                    <dd className="truncate">{place ?? "Cidade não informada"}</dd>
                  </div>
                  <div>
                    <dt className="sr-only">Telefone</dt>
                    <dd className="truncate">{r.phone ?? "Sem telefone"}</dd>
                  </div>
                  <div>
                    <dt className="sr-only">Uso</dt>
                    <dd>
                      {r.meetings} {r.meetings === 1 ? "conversa" : "conversas"} · {formatMinutes(r.seconds)}
                    </dd>
                  </div>
                  <div>
                    <dt className="sr-only">Cadastro</dt>
                    <dd>Cadastro {dateBr(r.created_at, user.timezone)}</dd>
                  </div>
                  <div>
                    <dt className="sr-only">Último acesso</dt>
                    <dd>Último acesso {dateBr(r.last_sign_in_at, user.timezone)}</dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 ? (
        <nav aria-label="Páginas" className="flex items-center justify-between text-[13px]">
          {pageNum > 1 ? (
            <Link href={link(pageNum - 1)} className="text-primary font-medium hover:underline">
              Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">
            Página {pageNum} de {pages}
          </span>
          {pageNum < pages ? (
            <Link href={link(pageNum + 1)} className="text-primary font-medium hover:underline">
              Próxima
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
