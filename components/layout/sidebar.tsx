"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Suspense, useCallback, useSyncExternalStore } from "react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { isActivePath, visibleNavItems } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "grava-eu:sidebar-collapsed";
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function getCollapsed() {
  return typeof window !== "undefined" && window.localStorage.getItem(STORAGE_KEY) === "1";
}

/**
 * Em rotas com parâmetros (ex.: /meetings/[id]) o caminho só existe na hora do
 * pedido. O menu aparece já no "casco" estático (sem item ativo) e o destaque
 * do item atual chega logo em seguida (Cache Components / navegação instantânea).
 */
export function Sidebar() {
  return (
    <Suspense fallback={<SidebarView pathname="" />}>
      <SidebarWithPath />
    </Suspense>
  );
}

function SidebarWithPath() {
  return <SidebarView pathname={usePathname()} />;
}

function SidebarView({ pathname }: { pathname: string }) {
  const collapsed = useSyncExternalStore(subscribe, getCollapsed, () => false);
  const toggle = useCallback(() => {
    window.localStorage.setItem(STORAGE_KEY, getCollapsed() ? "0" : "1");
    listeners.forEach((l) => l());
  }, []);

  const items = visibleNavItems("desktop");
  const primary = items.find((i) => i.primary);
  const rest = items.filter((i) => !i.primary);

  return (
    <aside
      data-collapsed={collapsed}
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200 md:flex",
        collapsed ? "w-[76px]" : "w-64",
      )}
    >
      <div className={cn("flex h-16 items-center px-4", collapsed ? "justify-center" : "justify-between")}>
        <Link href="/dashboard" aria-label="Grava Eu — início" className="rounded-lg">
          {collapsed ? <LogoMark /> : <Logo />}
        </Link>
        {!collapsed ? (
          <button
            type="button"
            onClick={toggle}
            aria-label="Recolher menu"
            className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <PanelLeftClose className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>

      <nav aria-label="Navegação principal" className="flex flex-1 flex-col gap-1 px-3 py-2">
        {primary ? (
          <Link
            href={primary.href}
            aria-current={isActivePath(pathname, primary.href) ? "page" : undefined}
            title={collapsed ? "Nova gravação" : undefined}
            className={cn(
              "mb-3 flex h-11 items-center gap-2.5 rounded-xl bg-record font-medium text-record-foreground shadow-soft transition-colors hover:bg-record/90",
              collapsed ? "justify-center px-0" : "px-3.5",
            )}
          >
            <primary.icon className="size-5" aria-hidden />
            {!collapsed ? <span>Nova gravação</span> : <span className="sr-only">Nova gravação</span>}
          </Link>
        ) : null}

        {rest.map(({ href, label, icon: Icon }) => {
          const active = isActivePath(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              title={collapsed ? label : undefined}
              className={cn(
                "flex h-10 items-center gap-3 rounded-xl text-sm font-medium transition-colors",
                collapsed ? "justify-center" : "px-3",
                active
                  ? "bg-secondary text-secondary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className={cn("size-[18px]", active && "text-primary")} aria-hidden />
              {!collapsed ? label : <span className="sr-only">{label}</span>}
            </Link>
          );
        })}
      </nav>

      {collapsed ? (
        <div className="flex justify-center p-3">
          <button
            type="button"
            onClick={toggle}
            aria-label="Expandir menu"
            className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <PanelLeftOpen className="size-4" aria-hidden />
          </button>
        </div>
      ) : (
        <p className="px-6 pb-5 text-xs text-muted-foreground">Você conversa. O Grava Eu organiza.</p>
      )}
    </aside>
  );
}
