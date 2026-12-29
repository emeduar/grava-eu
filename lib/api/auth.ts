import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Sb } from "@/lib/core/meetings";
import { publicEnv } from "@/lib/env";
import { getAdminClient, getAdminClientDiagnostics, hasServiceRole } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";
import { extractApiKey, hashApiKey, looksLikeApiKey, type ApiScope } from "./keys";

/**
 * Autenticação da API e do MCP por chave de API.
 *
 * A chave identifica o usuário; depois o servidor obtém uma sessão real
 * desse usuário no Supabase Auth (link mágico gerado e confirmado no próprio
 * servidor, sem e-mail). Assim, toda consulta passa pelo mesmo RLS do
 * aplicativo: a API e o MCP nunca enxergam mais do que o usuário enxerga.
 */
export type ApiContext = {
  sb: Sb;
  keyId: string;
  userId: string;
  email: string;
  organizationId: string;
  scopes: ApiScope[];
  via: "api" | "mcp";
  rate: { limit: number; remaining: number };
};

export type AuthFailure = { status: number; code: string; message: string; headers?: Record<string, string> };

export const RATE_LIMIT_PER_MINUTE = Number(process.env.API_RATE_LIMIT_PER_MINUTE ?? 120);

type CachedSession = { token: string; expiresAt: number };
const sessions = new Map<string, CachedSession>();
const inflight = new Map<string, Promise<CachedSession>>();

async function createUserSession(userId: string, email: string): Promise<CachedSession> {
  const admin = getAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) throw new Error(`generateLink: ${error?.message ?? "sem token"}`);
  const anon = createClient<Database>(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: verified, error: verifyError } = await anon.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  const session = verified?.session;
  if (verifyError || !session || session.user.id !== userId) throw new Error(`verifyOtp: ${verifyError?.message ?? "sessão inválida"}`);
  return { token: session.access_token, expiresAt: (session.expires_at ?? Math.floor(Date.now() / 1000) + 3600) * 1000 };
}

async function userAccessToken(userId: string, email: string): Promise<string> {
  const cached = sessions.get(userId);
  if (cached && cached.expiresAt - Date.now() > 5 * 60 * 1000) return cached.token;
  let p = inflight.get(userId);
  if (!p) {
    p = createUserSession(userId, email).finally(() => inflight.delete(userId));
    inflight.set(userId, p);
  }
  const s = await p;
  sessions.set(userId, s);
  return s.token;
}

export function userClient(accessToken: string): Sb {
  return createClient<Database>(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

const REASONS: Record<string, string> = {
  invalid: "Chave de API inválida.",
  revoked: "Esta chave de API foi revogada.",
  expired: "Esta chave de API expirou.",
  forbidden: "O usuário da chave não pertence mais à organização.",
};

export async function authenticateRequest(headers: Headers, via: "api" | "mcp"): Promise<ApiContext | AuthFailure> {
  const token = extractApiKey(headers);
  if (!token || !looksLikeApiKey(token)) {
    return {
      status: 401,
      code: "unauthorized",
      message: "Envie a chave de API no cabeçalho Authorization: Bearer ge_...",
      headers: { "WWW-Authenticate": 'Bearer realm="grava-eu"' },
    };
  }
  if (!hasServiceRole()) {
    return { status: 503, code: "not_configured", message: "A API ainda não foi ligada neste ambiente (falta a chave de serviço)." };
  }
  const admin = getAdminClient();
  const { data, error } = await admin.rpc("authenticate_api_key", {
    p_hash: hashApiKey(token),
    p_via: via,
    p_limit: RATE_LIMIT_PER_MINUTE,
  });
  if (error) {
    console.error("[api] authenticate_api_key RPC failed", {
      code: error.code,
      message: error.message,
      ...getAdminClientDiagnostics(),
    });
    return { status: 500, code: "internal", message: "Falha ao validar a chave." };
  }
  const r = data as {
    ok: boolean;
    reason?: string;
    key_id: string;
    user_id: string;
    email: string;
    organization_id: string;
    scopes: ApiScope[];
    limit: number;
    remaining: number;
    allowed: boolean;
  };
  if (!r.ok) {
    return {
      status: 401,
      code: r.reason ?? "invalid",
      message: REASONS[r.reason ?? "invalid"] ?? REASONS.invalid,
      headers: { "WWW-Authenticate": 'Bearer realm="grava-eu", error="invalid_token"' },
    };
  }
  const rateHeaders = { "X-RateLimit-Limit": String(r.limit), "X-RateLimit-Remaining": String(r.remaining) };
  if (!r.allowed) {
    return {
      status: 429,
      code: "rate_limited",
      message: `Limite de ${r.limit} requisições por minuto atingido. Tente de novo em instantes.`,
      headers: { ...rateHeaders, "Retry-After": "60" },
    };
  }
  let accessToken: string;
  try {
    accessToken = await userAccessToken(r.user_id, r.email);
  } catch (err) {
    console.error("[api] sessão do usuário", err instanceof Error ? err.message : err);
    return { status: 503, code: "session_unavailable", message: "Não foi possível abrir a sessão do usuário. Tente de novo." };
  }
  return {
    sb: userClient(accessToken),
    keyId: r.key_id,
    userId: r.user_id,
    email: r.email,
    organizationId: r.organization_id,
    scopes: r.scopes,
    via,
    rate: { limit: r.limit, remaining: r.remaining },
  };
}

export function isFailure(v: ApiContext | AuthFailure): v is AuthFailure {
  return "status" in v && !("sb" in v);
}

export function hasScope(ctx: ApiContext, scope: ApiScope): boolean {
  return ctx.scopes.includes(scope) || (scope === "read" && ctx.scopes.includes("write"));
}
