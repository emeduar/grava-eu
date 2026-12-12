import { exportResponse, parseFormat } from "@/lib/export/meeting-export";
import { createClient } from "@/lib/supabase/server";

type Shared = {
  title: string;
  minutes: { number: string; content_md: string; approved: boolean; is_test: boolean; header: string | null; footer: string | null } | null;
} | null;

/** Download da ata por link de compartilhamento (só leitura, com validade). */
export async function GET(request: Request, ctx: RouteContext<"/s/[token]/export">) {
  const { token } = await ctx.params;
  const format = parseFormat(new URL(request.url).searchParams.get("format"));
  if (!format || !/^[0-9a-f]{48}$/.test(token)) return new Response("Pedido inválido", { status: 400 });
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_shared_meeting", { p_token: token });
  const shared = data as unknown as Shared;
  if (!shared?.minutes?.content_md) return new Response("Link inválido ou expirado", { status: 404 });
  const m = shared.minutes;
  return exportResponse({
    format,
    markdown: m.content_md,
    title: `Ata ${m.number.replace("/", "-")} - ${shared.title}`,
    header: m.header,
    footer: m.footer,
    watermark: m.is_test ? "TESTE" : m.approved ? null : "RASCUNHO",
  });
}
