import { describe, expect, it } from "vitest";
import { isAuthPath, isProtectedPath, safeNextPath } from "@/lib/auth/routes";

describe("rotas de autenticação", () => {
  it("protege as telas internas", () => {
    expect(isProtectedPath("/dashboard")).toBe(true);
    expect(isProtectedPath("/meetings/123")).toBe(true);
    expect(isProtectedPath("/history")).toBe(true);
    expect(isProtectedPath("/")).toBe(false);
    expect(isProtectedPath("/login")).toBe(false);
    expect(isProtectedPath("/dashboardx")).toBe(false);
  });

  it("identifica telas de login", () => {
    expect(isAuthPath("/login")).toBe(true);
    expect(isAuthPath("/reset-password")).toBe(false);
  });

  it("bloqueia redirecionamento para fora do app", () => {
    expect(safeNextPath("/tasks")).toBe("/tasks");
    expect(safeNextPath("https://malicioso.com")).toBe("/dashboard");
    expect(safeNextPath("//malicioso.com")).toBe("/dashboard");
    expect(safeNextPath("/\\malicioso.com")).toBe("/dashboard");
    expect(safeNextPath("/\t//malicioso.com")).toBe("/dashboard");
    expect(safeNextPath("/\n//malicioso.com")).toBe("/dashboard");
    expect(safeNextPath("/\u0000//malicioso.com")).toBe("/dashboard");
    expect(safeNextPath("/dashboard?tab=tarefas#lista")).toBe("/dashboard?tab=tarefas#lista");
    expect(safeNextPath(null)).toBe("/dashboard");
  });
});
