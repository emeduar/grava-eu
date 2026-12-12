"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PRIMARY_USES } from "@/lib/onboarding";

const schema = z.object({
  fullName: z.string().trim().min(2, "Informe seu nome.").max(120),
  primaryUse: z.enum(PRIMARY_USES.map((u) => u.value) as [string, ...string[]]),
});

export async function saveOnboardingProfile(input: z.input<typeof schema>): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.fullName, primary_use: parsed.data.primaryUse })
    .eq("id", user.id);
  if (error) return { ok: false, error: "Não foi possível salvar agora. Tente de novo." };
  return { ok: true };
}

export async function completeOnboarding(): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", user.id);
  if (!error) {
    await supabase.rpc("log_event", { p_action: "onboarding.completed", p_organization_id: user.organizationId ?? undefined });
    revalidatePath("/", "layout");
  }
  return { ok: !error };
}
