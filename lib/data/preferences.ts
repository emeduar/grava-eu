import "server-only";
import type { CurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/** Registrar a localização nas novas gravações? Ligado por padrão; o navegador ainda pede permissão. */
export async function getSaveLocation(user: CurrentUser): Promise<boolean> {
  const sb = await createClient();
  const { data } = await sb.from("user_preferences").select("preferences").eq("user_id", user.id).maybeSingle();
  const prefs = (data?.preferences ?? {}) as { save_location?: unknown };
  return prefs.save_location !== false;
}
