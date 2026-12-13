import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { csvCell, listAdminUsers, type AdminUserRow } from "@/lib/data/admin";

const COLUMNS: [string, (r: AdminUserRow) => unknown][] = [
  ["Nome", (r) => r.full_name],
  ["E-mail", (r) => r.email],
  ["Telefone", (r) => r.phone],
  ["Empresa", (r) => r.company],
  ["Cargo", (r) => r.job_title],
  ["Cidade (perfil)", (r) => r.city],
  ["Cidade da última gravação", (r) => r.last_recording_city],
  ["Plano", (r) => r.plan],
  ["Administrador", (r) => (r.is_admin ? "sim" : "não")],
  ["Conversas", (r) => r.meetings],
  ["Minutos gravados", (r) => Math.round(r.seconds / 60)],
  ["Armazenamento (MB)", (r) => (r.storage_bytes / 1_048_576).toFixed(1)],
  ["Cadastro", (r) => r.created_at],
  ["Último acesso", (r) => r.last_sign_in_at],
];

/** Planilha (CSV, separada por ponto e vírgula para abrir certo no Excel em português). */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user.isPlatformAdmin) return new NextResponse("Não encontrado", { status: 404 });
  const search = new URL(request.url).searchParams.get("q");
  const rows: AdminUserRow[] = [];
  for (let offset = 0; offset < 20_000; offset += 1000) {
    const page = await listAdminUsers(user, { search, limit: 1000, offset });
    rows.push(...page.rows);
    if (page.rows.length < 1000) break;
  }
  const lines = [COLUMNS.map(([h]) => h).join(";"), ...rows.map((r) => COLUMNS.map(([, f]) => csvCell(f(r))).join(";"))];
  return new NextResponse("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="grava-eu-usuarios.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
