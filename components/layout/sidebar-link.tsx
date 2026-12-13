"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck, type LucideIcon } from "lucide-react";
import { Suspense } from "react";
import { useSidebarCollapsed } from "@/components/layout/sidebar-state";
import { isActivePath } from "@/lib/navigation";
import { cn } from "@/lib/utils";

type Props = { href: string; label: string; icon: LucideIcon };

/** Item do menu lateral (fundo verde-escuro da marca). */
export function SidebarLink(props: Props) {
  return (
    <Suspense fallback={<SidebarLinkView {...props} pathname="" />}>
      <SidebarLinkWithPath {...props} />
    </Suspense>
  );
}

/** Item "Administração". Fica aqui (lado do navegador) porque um ícone é uma função e não pode vir pronto do servidor. */
export function SidebarAdminLink() {
  return <SidebarLink href="/admin" label="Administração" icon={ShieldCheck} />;
}

function SidebarLinkWithPath(props: Props) {
  return <SidebarLinkView {...props} pathname={usePathname()} />;
}

function SidebarLinkView({ href, label, icon: Icon, pathname }: Props & { pathname: string }) {
  const { collapsed } = useSidebarCollapsed();
  const active = isActivePath(pathname, href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? label : undefined}
      className={cn(
        "group relative flex h-10 items-center gap-3 rounded-xl text-sm font-medium transition-colors",
        collapsed ? "justify-center" : "px-3",
        active ? "bg-white/10 text-white" : "text-white/65 hover:bg-white/5 hover:text-white",
      )}
    >
      {active ? <span className="bg-accent absolute top-2 bottom-2 left-0 w-1 rounded-full" aria-hidden /> : null}
      <Icon className={cn("size-[18px] shrink-0", active && "text-accent")} aria-hidden />
      {!collapsed ? label : <span className="sr-only">{label}</span>}
    </Link>
  );
}
