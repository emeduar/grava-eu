import { CheckSquare, History, Home, MessagesSquare, Mic, Upload, UserRound, type LucideIcon } from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Fase do produto em que a tela existe (spec 26). */
  phase: 1 | 2 | 3;
  /** Só aparece quando a tela estiver implementada (regra: nenhum botão sem função). */
  enabled: boolean;
  /** Item de destaque (botão Gravar). */
  primary?: boolean;
  mobile: boolean;
  desktop: boolean;
};

export const CURRENT_PHASE = 1 as const;

/**
 * Fonte única da navegação. Para liberar uma tela nova, marque `enabled: true`.
 * Telas de fases futuras continuam ocultas mesmo se listadas aqui.
 */
export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Início", icon: Home, phase: 1, enabled: true, mobile: true, desktop: true },
  { href: "/meetings", label: "Conversas", icon: MessagesSquare, phase: 1, enabled: true, mobile: true, desktop: true },
  {
    href: "/recording",
    label: "Gravar",
    icon: Mic,
    phase: 1,
    enabled: true,
    primary: true,
    mobile: true,
    desktop: true,
  },
  { href: "/import", label: "Importar", icon: Upload, phase: 1, enabled: true, mobile: false, desktop: true },
  { href: "/tasks", label: "Tarefas", icon: CheckSquare, phase: 1, enabled: true, mobile: true, desktop: true },
  { href: "/history", label: "Histórico", icon: History, phase: 1, enabled: true, mobile: false, desktop: true },
  { href: "/profile", label: "Perfil", icon: UserRound, phase: 1, enabled: true, mobile: true, desktop: true },
];

export function visibleNavItems(target: "mobile" | "desktop", items: NavItem[] = NAV_ITEMS): NavItem[] {
  return items.filter((i) => i.enabled && i.phase <= CURRENT_PHASE && i[target]);
}

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
