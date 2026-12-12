import "server-only";
import type { ApiKeyRow } from "@/components/profile/api-keys";
import type { CurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/** Chaves de API ativas do usuário (nunca devolve o hash). */
export async function getApiKeys(user: CurrentUser): Promise<ApiKeyRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("api_keys")
    .select("id, name, prefix, scopes, expires_at, last_used_at, last_used_via, created_at")
    .eq("user_id", user.id)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  const now = Date.now();
  return (data ?? []).map((k) => ({
    id: k.id,
    name: k.name,
    prefix: k.prefix,
    scopes: k.scopes,
    expiresAt: k.expires_at,
    lastUsedAt: k.last_used_at,
    lastUsedVia: k.last_used_via,
    createdAt: k.created_at,
    expired: k.expires_at ? new Date(k.expires_at).getTime() < now : false,
  }));
}
