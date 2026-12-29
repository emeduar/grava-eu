/**
 * Cria um usuário de demonstração com uma conversa importada (somente no
 * Supabase LOCAL). Usado para screenshots e testes manuais da etapa 3.
 *
 * Uso: node --import tsx scripts/seed-demo.ts <arquivo-de-audio> [email]
 * Depois: ALLOW_TEST_PROVIDERS=1 TRANSCRIPTION_PROVIDER=fixture AI_PROVIDER=fixture npm run worker -- --once
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) {
  console.error("Este script só roda contra o Supabase local.");
  process.exit(1);
}
const file = process.argv[2];
const email = process.argv[3] ?? "demo@grava.eu.local";
const password = "SenhaForte123!";

async function main() {
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Eduardo Demo" } });
  const user = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data: session, error: e1 } = await user.auth.signInWithPassword({ email, password });
  if (e1 || !session.user) throw e1;
  await user.from("profiles").update({ onboarding_completed_at: new Date().toISOString() } as never).eq("id", session.user.id);

  const bytes = await readFile(file);
  const sha = createHash("sha256").update(bytes).digest("hex");
  const { data: reg, error: e2 } = await user.rpc("register_upload", {
    p_kind: "import",
    p_title: "Reunião de planejamento comercial",
    p_filename: basename(file),
    p_mime_type: file.endsWith(".mp3") ? "audio/mpeg" : "audio/mp4",
    p_size_bytes: bytes.length,
    p_sha256: sha,
    p_source: "video_call",
    p_allow_duplicate: true,
  });
  if (e2) throw e2;
  const r = reg as { recording_id: string; storage_path: string; meeting_id: string };
  const { error: e3 } = await user.storage.from("recordings").upload(r.storage_path, bytes, {
    contentType: file.endsWith(".mp3") ? "audio/mpeg" : "audio/mp4",
  });
  if (e3) throw e3;
  const { error: e4 } = await user.rpc("complete_upload", { p_recording_id: r.recording_id });
  if (e4) throw e4;
  console.log(JSON.stringify({ email, password, meeting_id: r.meeting_id }));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
