import { describe, expect, it } from "vitest";
import { Home } from "lucide-react";
import { isActivePath, NAV_ITEMS, visibleNavItems, type NavItem } from "@/lib/navigation";

describe("navegação", () => {
  it("barra inferior do celular segue a spec 4.3", () => {
    expect(visibleNavItems("mobile").map((i) => i.label)).toEqual(["Início", "Conversas", "Gravar", "Tarefas", "Perfil"]);
  });

  it("Histórico aparece no menu do computador e no Perfil do celular", () => {
    expect(visibleNavItems("desktop").map((i) => i.label)).toContain("Histórico");
    expect(visibleNavItems("mobile").map((i) => i.label)).not.toContain("Histórico");
  });

  it("oculta telas desativadas ou de fases futuras", () => {
    const extra: NavItem[] = [
      ...NAV_ITEMS,
      { href: "/assistant", label: "Assistente IA", icon: Home, phase: 2, enabled: true, mobile: false, desktop: true },
      { href: "/integrations", label: "Integrações", icon: Home, phase: 1, enabled: false, mobile: false, desktop: true },
    ];
    const labels = visibleNavItems("desktop", extra).map((i) => i.label);
    expect(labels).not.toContain("Assistente IA");
    expect(labels).not.toContain("Integrações");
    expect(labels).toContain("Importar");
  });

  it("marca item ativo inclusive em subpáginas", () => {
    expect(isActivePath("/meetings/abc", "/meetings")).toBe(true);
    expect(isActivePath("/meetingsx", "/meetings")).toBe(false);
  });
});
