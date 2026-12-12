import { renderSummaryMarkdown } from "@/lib/ai/minutes";
import type { MeetingAnalysis } from "@/lib/ai/schema";
import { getCurrentUser } from "@/lib/auth/session";
import { exportResponse, parseFormat } from "@/lib/export/meeting-export";
import { createClient } from "@/lib/supabase/server";

/**
 * Exporta a ata (versão atual ou uma versão específica) ou o resumo em PDF,
 * DOCX ou Markdown (spec 12.2). O acesso é conferido pelo RLS do usuário.
 * GET /meetings/{id}/export?doc=minutes|summary&format=pdf|docx|md&version=N
 */
export async function GET(request: Request, ctx: RouteContext<"/meetings/[id]/export">) {
  const { id } = await ctx.params;
  const url = new URL(request.url);
  const format = parseFormat(url.searchParams.get("format"));
  const doc = url.searchParams.get("doc") ?? "minutes";
  if (!format || !/^[0-9a-f-]{36}$/i.test(id)) return new Response("Pedido inválido", { status: 400 });

  const user = await getCurrentUser();
  const supabase = await createClient();
  const { data: meeting } = await supabase
    .from("meetings")
    .select("id, title, organization_id, started_at, created_at, duration_seconds")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!meeting) return new Response("Não encontrado", { status: 404 });

  if (doc === "summary") {
    const { data: s } = await supabase
      .from("summaries")
      .select("content, is_test")
      .eq("meeting_id", id)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!s) return new Response("Resumo ainda não gerado", { status: 404 });
    const md = renderSummaryMarkdown(s.content as unknown as MeetingAnalysis, {
      timeZone: user.timezone,
      isTest: s.is_test,
      meetingTitle: meeting.title,
      startedAtIso: meeting.started_at ?? meeting.created_at,
      durationSeconds: meeting.duration_seconds,
    });
    return exportResponse({ format, markdown: md, title: `Resumo - ${meeting.title}`, watermark: s.is_test ? "TESTE" : null });
  }

  const { data: m } = await supabase.from("meeting_minutes").select("*").eq("meeting_id", id).maybeSingle();
  if (!m) return new Response("Ata ainda não gerada", { status: 404 });
  const requested = Number(url.searchParams.get("version"));
  const version = Number.isInteger(requested) && requested > 0 ? requested : m.current_version;
  const { data: v } = await supabase
    .from("document_versions")
    .select("content_md, version")
    .eq("minutes_id", m.id)
    .eq("version", version)
    .maybeSingle();
  if (!v) return new Response("Versão não encontrada", { status: 404 });

  const approved = m.approved_version === v.version;
  return exportResponse({
    format,
    markdown: v.content_md,
    title: `Ata ${m.number.replace("/", "-")} - ${meeting.title}`,
    header: m.header_text,
    footer: m.footer_text,
    watermark: m.is_test ? "TESTE" : approved ? null : "RASCUNHO",
  });
}
