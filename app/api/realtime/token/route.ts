import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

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
    return NextResponse.json(
      { token: body.access_token, expiresIn: body.expires_in ?? 60 },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: { code: "provider_error" } }, { status: 502 });
  }
}
