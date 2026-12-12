import { getCurrentUser } from "@/lib/auth/session";
import { getMeeting, getTranscript, isUuid } from "@/lib/core/meetings";
import { BATCH_FORMATS, BATCH_LIMIT, buildTranscriptBundle, type BatchItem } from "@/lib/export/transcript-batch";
import { createClient } from "@/lib/supabase/server";
import { TRANSCRIPT_MIME, type TranscriptExportFormat } from "@/lib/transcript/formats";

/**
 * Exporta transcrições de uma ou várias conversas (spec 16: exportação em lote).
 * GET /meetings/export?ids=a,b,c&format=txt|md|json|csv|srt|vtt
 * Uma conversa → o arquivo direto; várias → um .zip. O RLS do usuário decide o que ele pode ler.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const format = url.searchParams.get("format") ?? "txt";
  const ids = [...new Set((url.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()))].filter(isUuid);
  if (!(BATCH_FORMATS as readonly string[]).includes(format) || !ids.length) {
    return new Response("Pedido inválido", { status: 400 });
  }
  if (ids.length > BATCH_LIMIT) return new Response(`Exporte no máximo ${BATCH_LIMIT} conversas por vez.`, { status: 400 });

  const user = await getCurrentUser();
  const sb = await createClient();
  const items: BatchItem[] = [];
  for (const id of ids) {
    try {
      const m = await getMeeting(sb, user.id, id);
      const tr = await getTranscript(sb, id);
      if (!tr) continue;
      items.push({ meta: { title: m.title, date: m.startedAt ?? m.createdAt, durationSeconds: m.durationSeconds }, segments: tr.segments });
    } catch {
      // Sem acesso ou inexistente: só fica de fora do pacote.
    }
  }
  if (!items.length) return new Response("Nenhuma das conversas escolhidas tem transcrição.", { status: 404 });

  const f = format as TranscriptExportFormat;
  const out = buildTranscriptBundle(items, f);
  return new Response(out.body as BodyInit, {
    headers: {
      "Content-Type": out.zipped ? "application/zip" : TRANSCRIPT_MIME[f],
      "Content-Disposition": `attachment; filename="${out.filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
