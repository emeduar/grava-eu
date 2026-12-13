import "server-only";
import type { CurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/** Números gerais da plataforma (só administradores; o banco confere e registra). */
export type AdminOverview = {
  users: number;
  users_7d: number;
  users_30d: number;
  active_30d: number;
  meetings: number;
  meetings_30d: number;
  seconds: number;
  storage_bytes: number;
};

export type AdminUserRow = {
  id: string;
  email: string;
  full_name: string | null;
  display_name: string | null;
  phone: string | null;
  company: string | null;
  job_title: string | null;
  city: string | null;
  last_recording_city: string | null;
  is_admin: boolean;
  plan: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  meetings: number;
  seconds: number;
  storage_bytes: number;
};

export const ADMIN_PAGE_SIZE = 25;

function assertAdmin(user: CurrentUser) {
  if (!user.isPlatformAdmin) throw new Error("forbidden");
}

export async function getAdminOverview(user: CurrentUser): Promise<AdminOverview> {
  assertAdmin(user);
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_overview");
  if (error) throw new Error(error.message);
  return data as unknown as AdminOverview;
}

export async function listAdminUsers(
  user: CurrentUser,
  opts: { search?: string | null; limit?: number; offset?: number },
): Promise<{ total: number; rows: AdminUserRow[] }> {
  assertAdmin(user);
  const sb = await createClient();
  const { data, error } = await sb.rpc("admin_list_users", {
    p_search: opts.search?.trim() || undefined,
    p_limit: opts.limit ?? ADMIN_PAGE_SIZE,
    p_offset: opts.offset ?? 0,
  });
  if (error) throw new Error(error.message);
  const body = data as unknown as { total: number; rows: AdminUserRow[] };
  return { total: body.total ?? 0, rows: body.rows ?? [] };
}

/** Uma linha de planilha (CSV) com aspas e sem fórmulas (proteção contra "CSV injection"). */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
