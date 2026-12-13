import "server-only";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  timezone: string;
  organizationId: string | null;
  organizationName: string | null;
  providers: string[];
  primaryUse: string | null;
  onboardingCompletedAt: string | null;
  /** Administrador da plataforma (só o banco define). */
  isPlatformAdmin: boolean;
};

/** Camada de acesso a dados (DAL): lê a sessão e o perfil uma vez por requisição. */
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  if (!isSupabaseConfigured()) redirect("/login");

  // O cliente do Supabase e a validação do JWT leem o relógio (Date.now). Isso só pode
  // acontecer na hora do pedido, nunca no pré-render (Cache Components).
  await io();
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "id, email, full_name, display_name, avatar_url, timezone, primary_use, onboarding_completed_at, is_platform_admin, default_organization_id, organizations:default_organization_id (name)",
    )
    .eq("id", userId)
    .maybeSingle();

  const claims = claimsData.claims as { email?: string; app_metadata?: { providers?: string[] } };
  return {
    id: userId,
    email: profile?.email ?? claims.email ?? "",
    fullName: profile?.full_name ?? null,
    displayName: profile?.display_name ?? null,
    avatarUrl: profile?.avatar_url ?? null,
    timezone: profile?.timezone ?? "America/Sao_Paulo",
    organizationId: profile?.default_organization_id ?? null,
    organizationName: profile?.organizations?.name ?? null,
    providers: claims.app_metadata?.providers ?? [],
    primaryUse: profile?.primary_use ?? null,
    onboardingCompletedAt: profile?.onboarding_completed_at ?? null,
    isPlatformAdmin: profile?.is_platform_admin ?? false,
  };
});

export { firstName, initials } from "@/lib/auth/session-helpers";
