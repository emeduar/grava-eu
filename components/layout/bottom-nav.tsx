"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { isActivePath, visibleNavItems } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * Em rotas com parâmetros (ex.: /meetings/[id]) o caminho só existe na hora do
 * pedido. O menu aparece já no "casco" estático (sem item ativo) e o destaque
 * do item atual chega logo em seguida (Cache Components / navegação instantânea).
 */
export function BottomNav() {
  return (
    <Suspense fallback={<BottomNavView pathname="" />}>
      <BottomNavWithPath />
    </Suspense>
  );
}

function BottomNavWithPath() {
  return <BottomNavView pathname={usePathname()} />;
}

function BottomNavView({ pathname }: { pathname: string }) {
  const items = visibleNavItems("mobile");

  return (
    <nav
      aria-label="Navegação principal"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t bg-nav backdrop-blur-xl md:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5 items-end px-2 pt-1.5 pb-1.5">
        {items.map(({ href, label, icon: Icon, primary }) => {
          const active = isActivePath(pathname, href);
          if (primary) {
            return (
              <li key={href} className="flex justify-center">
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className="-mt-5 flex flex-col items-center gap-1 text-[11px] font-medium"
                >
                  <span className="grid size-14 place-items-center rounded-full bg-record text-record-foreground shadow-lg ring-4 ring-background transition-transform active:scale-95">
                    <Icon className="size-6" aria-hidden />
                  </span>
                  <span className={cn(active ? "text-foreground" : "text-muted-foreground")}>{label}</span>
                </Link>
              </li>
            );
          }
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "grid h-7 w-12 place-items-center rounded-full transition-colors",
                    active && "bg-accent text-accent-foreground",
                  )}
                >
                  <Icon className="size-5" aria-hidden />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
