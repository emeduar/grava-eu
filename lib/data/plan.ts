import "server-only";
import type { CurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { FileLimits } from "@/lib/media/formats";

const DEFAULT_LIMITS: FileLimits = {
  maxFileBytes: 1024 * 1024 * 1024,
  maxDurationSeconds: 4 * 3600,
  maxBatchFiles: 50,
  audioRetentionDays: 30,
};

/** Limites do plano vigente (ficam no banco — spec 30.4). */
export async function getPlanLimits(user: CurrentUser): Promise<FileLimits> {
  if (!user.organizationId) return DEFAULT_LIMITS;
  const supabase = await createClient();
  const { data } = await supabase
    .from("subscriptions")
    .select("plans (max_file_bytes, max_duration_seconds, max_batch_files, audio_retention_days)")
    .eq("organization_id", user.organizationId)
    .maybeSingle();
  const p = data?.plans;
  if (!p) return DEFAULT_LIMITS;
  return {
    maxFileBytes: Number(p.max_file_bytes),
    maxDurationSeconds: p.max_duration_seconds,
    maxBatchFiles: p.max_batch_files,
    audioRetentionDays: p.audio_retention_days,
  };
}
