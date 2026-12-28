import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

let admin: SupabaseClient<Database> | null = null;

const serviceUrl = () => (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const serviceKey = () => (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

/** Safe metadata to compare deployment configuration without exposing credentials. */
export function getAdminClientDiagnostics(): { supabaseHost: string | null; keyFormat: string; jwtRole: string | null } {
  let supabaseHost: string | null = null;
  try {
    supabaseHost = new URL(serviceUrl()).host;
  } catch {
    // Keep malformed or missing URLs out of logs.
  }
  const key = serviceKey();
  const keyFormat = key.startsWith("sb_secret_")
    ? "sb_secret"
    : key.startsWith("sb_publishable_")
      ? "sb_publishable"
      : key.split(".").length === 3
        ? "jwt"
        : key
          ? "other"
          : "missing";
  let jwtRole: string | null = null;
  if (keyFormat === "jwt") {
    try {
      const payload = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8")) as { role?: unknown };
      if (typeof payload.role === "string") jwtRole = payload.role;
    } catch {
      // Ignore malformed payloads; never log key material.
    }
  }
  return { supabaseHost, keyFormat, jwtRole };
}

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
