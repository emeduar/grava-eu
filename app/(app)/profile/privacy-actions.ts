"use server";

import { getCurrentUser } from "@/lib/auth/session";
import { getAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { resetPasswordSchema } from "@/lib/validation/auth";

export async function deleteMyAccount(currentPassword: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!currentPassword || currentPassword.length > 72) return { ok: false, error: "Informe sua senha atual." };
  const supabase = await createClient();
  const { error: authError } = await supabase.auth.signInWithPassword({ email: user.email, password: currentPassword });
  if (authError) return { ok: false, error: "Senha atual incorreta." };

  const admin = getAdminClient();
  const { data: recordings, error: recordingsError } = await admin.from("recordings").select("storage_path,audio_path").eq("owner_id", user.id);
  if (recordingsError) return { ok: false, error: "Não foi possível localizar seus arquivos. Tente novamente." };
  const paths = [...new Set((recordings ?? []).flatMap((r) => [r.storage_path, r.audio_path]).filter((p): p is string => Boolean(p)))];
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await admin.storage.from("recordings").remove(paths.slice(i, i + 100));
    if (error) return { ok: false, error: "Não foi possível remover os áudios. Seus dados não foram excluídos." };
  }

  const { data: ownedOrganizations, error: orgsError } = await admin.from("organizations").select("id").eq("created_by", user.id);
  if (orgsError) return { ok: false, error: "Não foi possível preparar a remoção da conta." };
  for (const organization of ownedOrganizations ?? []) {
    const { data: members, error: membersError } = await admin.from("organization_members").select("user_id,role").eq("organization_id", organization.id).neq("user_id", user.id);
    if (membersError) return { ok: false, error: "Não foi possível transferir suas organizações." };
    const successor = [...(members ?? [])].sort((a, b) => Number(b.role === "admin") - Number(a.role === "admin"))[0];
    if (successor) {
      if (successor.role !== "admin") {
        const { error } = await admin.from("organization_members").update({ role: "admin" }).eq("organization_id", organization.id).eq("user_id", successor.user_id);
        if (error) return { ok: false, error: "Não foi possível transferir a administração da organização." };
      }
      const { error } = await admin.from("organizations").update({ created_by: successor.user_id }).eq("id", organization.id);
      if (error) return { ok: false, error: "Não foi possível transferir a administração da organização." };
    } else {
      const { error } = await admin.from("organizations").update({ created_by: null }).eq("id", organization.id);
      if (error) return { ok: false, error: "Não foi possível remover a titularidade da organização." };
    }
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return { ok: false, error: "Não foi possível excluir a conta. Tente novamente." };
  return { ok: true };
}

export async function changeMyPassword(input: { currentPassword: string; password: string; confirm: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  const parsed = resetPasswordSchema.safeParse({ password: input.password, confirm: input.confirm });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira a nova senha." };
  const supabase = await createClient();
  const { error: reauthError } = await supabase.auth.signInWithPassword({ email: user.email, password: input.currentPassword });
  if (reauthError) return { ok: false, error: "Senha atual incorreta." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, error: error.message.toLowerCase().includes("same password") ? "A nova senha precisa ser diferente da atual." : "Não foi possível trocar a senha." };
  return { ok: true };
}
