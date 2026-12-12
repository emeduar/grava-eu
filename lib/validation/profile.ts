import { z } from "zod";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo de ${max} caracteres.`)
    .transform((v) => (v === "" ? null : v));

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Informe seu nome.").max(120, "Nome muito longo."),
  displayName: optional(60),
  phone: optional(30).refine((v) => v === null || /^[+\d\s()-]{8,30}$/.test(v), "Telefone inválido."),
  company: optional(120),
  jobTitle: optional(120),
  city: optional(120),
});

export type ProfileFormInput = z.input<typeof profileSchema>;
export type ProfileInput = z.output<typeof profileSchema>;
