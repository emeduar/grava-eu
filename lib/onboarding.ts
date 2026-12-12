/** Opções do "uso principal" no onboarding (spec 30.1). */
export const PRIMARY_USES = [
  { value: "meetings", label: "Reuniões de trabalho" },
  { value: "sales_calls", label: "Ligações com clientes" },
  { value: "consulting", label: "Atendimentos e consultas" },
  { value: "classes", label: "Aulas e palestras" },
  { value: "voice_notes", label: "Ideias e lembretes por voz" },
  { value: "other", label: "Outro" },
] as const;

export type PrimaryUse = (typeof PRIMARY_USES)[number]["value"];
