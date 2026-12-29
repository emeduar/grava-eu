import { z } from "zod";

const email = z.string().trim().min(1, "Informe seu e-mail.").email("E-mail inválido.");
const password = z
  .string()
  .min(12, "A senha precisa de pelo menos 12 caracteres.")
  .max(72, "A senha pode ter no máximo 72 caracteres.")
  .regex(/[a-z]/, "Use pelo menos uma letra minúscula.")
  .regex(/[A-Z]/, "Use pelo menos uma letra maiúscula.")
  .regex(/\d/, "Use pelo menos um número.")
  .regex(/[^A-Za-z0-9]/, "Use pelo menos um símbolo.")
  .refine((value) => !/^(?:123456789012|password1234|senha123456|qwerty123456|abcdefgh1234)$/i.test(value), "Escolha uma senha menos previsível.")
  .refine((value) => !/(.)\1{7,}/.test(value), "Evite repetir o mesmo caractere.");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Informe sua senha."),
});

export const magicLinkSchema = z.object({ email });

export const signupSchema = z.object({
  fullName: z.string().trim().min(2, "Informe seu nome.").max(120, "Nome muito longo."),
  email,
  password,
  acceptTerms: z.literal(true, { error: "É preciso aceitar os termos para continuar." }),
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "As senhas não conferem." });

export type LoginInput = z.infer<typeof loginSchema>;
export type SignupInput = z.infer<typeof signupSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** Traduz mensagens de erro do Supabase Auth para pt-BR. */
export function authErrorMessage(error: { message?: string; code?: string } | null | undefined): string {
  if (!error) return "";
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  if (code === "invalid_credentials" || msg.includes("invalid login credentials")) return "E-mail ou senha incorretos.";
  if (code === "email_not_confirmed" || msg.includes("email not confirmed"))
    return "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.";
  if (code === "user_already_exists" || msg.includes("already registered")) return "Já existe uma conta com este e-mail.";
  if (code === "weak_password") return "Senha fraca. Use letras, números e pelo menos 8 caracteres.";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || msg.includes("rate limit"))
    return "Muitas tentativas. Aguarde um instante e tente novamente.";
  if (code === "validation_failed" && msg.includes("provider is not enabled"))
    return "Este método de entrada ainda não foi ativado. Use e-mail e senha por enquanto.";
  if (msg.includes("provider is not enabled") || msg.includes("unsupported provider"))
    return "Este método de entrada ainda não foi ativado. Use e-mail e senha por enquanto.";
  if (code === "same_password") return "A nova senha precisa ser diferente da atual.";
  if (msg.includes("failed to fetch") || msg.includes("network")) return "Sem conexão com o servidor. Verifique sua internet.";
  return "Não foi possível concluir agora. Tente novamente.";
}
