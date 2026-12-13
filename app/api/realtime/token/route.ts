import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getUsageSummary } from "@/lib/data/dashboard";
import { createClient } from "@/lib/supabase/server";

/** Limites para evitar abuso (cada token abre uma conexão paga no Deepgram). */
const MIN_INTERVAL_MS = 15_000;
const MAX_PER_DAY = 40;

/**
 * Token temporário do Deepgram para a transcrição ao vivo no navegador.
 * Só para quem está logado; a chave (DEEPGRAM_API_KEY) nunca sai do servidor.
 */
export async function POST() {
  const key = process.env.DEEPGRAM_API_KEY?.trim();
  if (!key) return NextResponse.json({ error: { code: "not_configured" } }, { status: 503 });

  const sb = await createClient();
  const { data } = await sb.auth.getClaims();
  if (!data?.claims?.sub) return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  const user = await getCurrentUser();

  // Plano: sem minutos de transcrição sobrando, sem texto ao vivo.
  const usage = await getUsageSummary(user).catch(() => null);
  if (!usage || usage.minutesUsedSeconds >= usage.minutesLimitSeconds) {
    return NextResponse.json({ error: { code: "quota_exceeded" } }, { status: 402 });
  }

  // Ritmo: 1 token a cada 15 s e no máximo 40 por dia (contados no registro de auditoria do próprio usuário).
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const { data: recent, count } = await sb
    .from("audit_logs")
    .select("created_at", { count: "exact" })
    .eq("user_id", user.id)
    .eq("action", "realtime.token_issued")
    .gte("created_at", dayAgo)
    .order("created_at", { ascending: false })
    .limit(1);
  const last = recent?.[0]?.created_at ? Date.parse(recent[0].created_at) : 0;
  if ((count ?? 0) >= MAX_PER_DAY || Date.now() - last < MIN_INTERVAL_MS) {
    return NextResponse.json({ error: { code: "rate_limited" } }, { status: 429 });
  }

  try {
    const res = await fetch("https://api.deepgram.com/v1/auth/grant", {
      method: "POST",
      headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl_seconds: 60 }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return NextResponse.json({ error: { code: "provider_error" } }, { status: 502 });
    const body = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!body.access_token) return NextResponse.json({ error: { code: "provider_error" } }, { status: 502 });
    await sb.rpc("log_event", {
      p_action: "realtime.token_issued",
      p_organization_id: user.organizationId ?? undefined,
    });
    return NextResponse.json(
      { token: body.access_token, expiresIn: body.expires_in ?? 60 },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: { code: "provider_error" } }, { status: 502 });
  }
}
