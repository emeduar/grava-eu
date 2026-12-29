import { describe, expect, it } from "vitest";
import { authErrorMessage, resetPasswordSchema, signupSchema } from "@/lib/validation/auth";
import { profileSchema } from "@/lib/validation/profile";

describe("validação", () => {
  it("cadastro exige senha forte e aceite dos termos", () => {
    const base = { fullName: "Ana", email: "ana@exemplo.com", password: "AnaReuniao2026!", acceptTerms: true };
    expect(signupSchema.safeParse(base).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, password: "abcdefgh" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, password: "123456789012" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, password: "1234567" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, acceptTerms: false }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, email: "x" }).success).toBe(false);
  });

  it("confirmação de senha precisa conferir", () => {
    expect(resetPasswordSchema.safeParse({ password: "abc12345", confirm: "abc12346" }).success).toBe(false);
  });

  it("perfil converte campos vazios em nulo", () => {
    const r = profileSchema.parse({ fullName: "Ana Souza", displayName: "", phone: "", company: " ", jobTitle: "CEO" });
    expect(r).toMatchObject({ displayName: null, phone: null, company: null, jobTitle: "CEO" });
    expect(profileSchema.safeParse({ fullName: "Ana", phone: "abc" }).success).toBe(false);
  });

  it("traduz erros do Supabase", () => {
    expect(authErrorMessage({ code: "invalid_credentials" })).toBe("E-mail ou senha incorretos.");
    expect(authErrorMessage({ message: "Unsupported provider: provider is not enabled" })).toMatch(/ainda não foi ativado/);
    expect(authErrorMessage({ message: "algo estranho" })).toMatch(/Tente novamente/);
  });
});
