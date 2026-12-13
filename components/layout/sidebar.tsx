"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { LogoMark } from "@/components/brand/logo";
import { SidebarLink } from "@/components/layout/sidebar-link";
import { useSidebarCollapsed } from "@/components/layout/sidebar-state";
import { visibleNavItems } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const WORK = ["/dashboard", "/meetings", "/tasks", "/import"];

/**
 * Menu lateral do computador: verde-escuro da marca, busca, botão Gravar,
 * grupos "Trabalho" e "Conta" e, no rodapé, o consumo do plano e a pessoa.
 * `adminItem` e `footer` vêm do servidor (dependem do usuário).
 */
export function Sidebar({ adminItem, footer }: { adminItem?: ReactNode; footer?: ReactNode }) {
  const { collapsed, toggle } = useSidebarCollapsed();
  const router = useRouter();
  const [q, setQ] = useState("");

  const items = visibleNavItems("desktop");
  const primary = items.find((i) => i.primary);
  const work = WORK.map((h) => items.find((i) => i.href === h)).filter((i) => i !== undefined);
  const account = items.filter((i) => !i.primary && !WORK.includes(i.href));

  return (
    <aside
      data-collapsed={collapsed}
      className={cn(
        "bg-brand-sidebar sticky top-0 hidden h-dvh shrink-0 flex-col text-white transition-[width] duration-200 md:flex",
        collapsed ? "w-[76px]" : "w-64",
      )}
    >
      <div className={cn("flex h-16 items-center px-4", collapsed ? "justify-center" : "justify-between")}>
        <Link href="/dashboard" aria-label="Grava Eu — início" className="flex items-center gap-2.5 rounded-lg">
          <LogoMark className="rounded-[10px] ring-1 ring-white/15" />
          {!collapsed ? <span className="text-[17px] font-semibold tracking-tight">Grava Eu</span> : null}
        </Link>
        {!collapsed ? (
          <button
            type="button"
            onClick={toggle}
            aria-label="Recolher menu"
            className="grid size-9 place-items-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white"
          >
            <PanelLeftClose className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>

      <div className="space-y-3 px-3 pt-1">
        {collapsed ? (
          <Link
            href="/meetings"
            title="Buscar conversas"
            className="mx-auto grid size-10 place-items-center rounded-xl text-white/65 hover:bg-white/5 hover:text-white"
          >
            <Search className="size-[18px]" aria-hidden />
            <span className="sr-only">Buscar conversas</span>
          </Link>
        ) : (
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const term = q.trim();
              router.push(term ? `/meetings?q=${encodeURIComponent(term)}` : "/meetings");
            }}
          >
            <label className="relative block">
              <span className="sr-only">Buscar nas conversas</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-white/50" aria-hidden />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar nas conversas"
                className="h-10 w-full rounded-xl border border-white/10 bg-white/5 pr-3 pl-9 text-sm text-white placeholder:text-white/45 focus:border-white/30 focus:outline-none"
              />
            </label>
          </form>
        )}

        {primary ? (
          <Link
            href={primary.href}
            title={collapsed ? "Nova gravação" : undefined}
            className={cn(
              "bg-record text-record-foreground hover:bg-record/90 flex h-11 items-center gap-2.5 rounded-xl font-medium shadow-lg shadow-black/20 transition-colors",
              collapsed ? "justify-center px-0" : "px-3.5",
            )}
          >
            <primary.icon className="size-5" aria-hidden />
            {!collapsed ? <span>Nova gravação</span> : <span className="sr-only">Nova gravação</span>}
          </Link>
        ) : null}
      </div>

      <nav aria-label="Navegação principal" className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-4">
        <Group label="Trabalho" collapsed={collapsed} />
        {work.map((i) => (
          <SidebarLink key={i.href} href={i.href} label={i.label} icon={i.icon} />
        ))}
        <Group label="Conta" collapsed={collapsed} className="mt-4" />
        {account.map((i) => (
          <SidebarLink key={i.href} href={i.href} label={i.label} icon={i.icon} />
        ))}
        {adminItem}
      </nav>

      <div className="space-y-2 border-t border-white/10 p-3">
        {!collapsed ? footer : null}
        {collapsed ? (
          <button
            type="button"
            onClick={toggle}
            aria-label="Expandir menu"
            className="mx-auto grid size-9 place-items-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white"
          >
            <PanelLeftOpen className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
    </aside>
  );
}

function Group({ label, collapsed, className }: { label: string; collapsed: boolean; className?: string }) {
  if (collapsed) return <div className={cn("mx-auto my-1 h-px w-6 bg-white/10", className)} aria-hidden />;
  return <p className={cn("px-3 pt-1 pb-1 text-[11px] font-semibold tracking-wider text-white/40 uppercase", className)}>{label}</p>;
}
