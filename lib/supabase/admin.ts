import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

let admin: SupabaseClient<Database> | null = null;

const serviceUrl = () => (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const serviceKey = () => (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

export function hasServiceRole(): boolean {
  return Boolean(serviceUrl() && serviceKey());
}

/** Cliente service_role: só no servidor (API, MCP). Nunca importar em componente cliente. */
export function getAdminClient(): SupabaseClient<Database> {
  if (admin) return admin;
  const url = serviceUrl();
  const key = serviceKey();
  if (!url || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada");
  admin = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}
