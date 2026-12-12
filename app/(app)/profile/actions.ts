"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { profileSchema, type ProfileFormInput } from "@/lib/validation/profile";

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function updateProfile(input: ProfileFormInput): Promise<ActionResult> {
  const user = await getCurrentUser();
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const supabase = await createClient();
  const v = parsed.data;
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: v.fullName,
      display_name: v.displayName,
      phone: v.phone,
      company: v.company,
      job_title: v.jobTitle,
    })
    .eq("id", user.id);
  if (error) return { ok: false, error: "Não foi possível salvar agora. Tente novamente." };

  await supabase.rpc("log_event", { p_action: "profile.updated", p_organization_id: user.organizationId ?? undefined, p_entity_type: "profile", p_entity_id: user.id });
  revalidatePath("/", "layout");
  return { ok: true };
}
