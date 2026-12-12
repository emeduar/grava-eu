"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { reverseGeocode } from "@/lib/location/geocode";
import { createClient } from "@/lib/supabase/server";

type DbResult = PromiseLike<{ data: unknown[] | null; error: unknown }>;
type LocationTable = {
  upsert: (row: Record<string, unknown>, opts: { onConflict: string }) => { select: (c: string) => DbResult };
  delete: () => { eq: (c: string, v: string) => { eq: (c: string, v: string) => DbResult } };
};

type Result = { ok: true } | { ok: false; error: string };

const locationSchema = z.object({
  meetingId: z.uuid(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100_000).nullable().optional(),
  capturedAt: z.iso.datetime().optional(),
});

export type MeetingLocationInput = z.input<typeof locationSchema>;

/** Guarda onde a gravação foi feita (só o dono da conversa). */
export async function saveMeetingLocation(input: MeetingLocationInput): Promise<Result> {
  const p = locationSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Localização inválida." };
  const user = await getCurrentUser();
  const sb = await createClient();
  const { lat, lng, accuracy, capturedAt, meetingId } = p.data;
  const place = await reverseGeocode(lat, lng);
  // TODO(tipos): trocar por sb.from("meeting_locations") quando types/database.ts for regenerado no CI.
  const locations = (sb as unknown as { from: (t: string) => LocationTable }).from("meeting_locations");
  const { data, error } = await locations
    .upsert(
      {
        meeting_id: meetingId,
        owner_id: user.id,
        lat,
        lng,
        accuracy_m: accuracy ?? null,
        label: place.label,
        city: place.city,
        captured_at: capturedAt ?? new Date().toISOString(),
      },
      { onConflict: "meeting_id" },
    )
    .select("meeting_id");
  if (error || !data?.length) return { ok: false, error: "Não foi possível salvar a localização." };
  revalidatePath(`/meetings/${meetingId}`);
  return { ok: true };
}

/** Apaga a localização de uma conversa. */
export async function clearMeetingLocation(meetingId: string): Promise<Result> {
  if (!z.uuid().safeParse(meetingId).success) return { ok: false, error: "Conversa inválida." };
  const user = await getCurrentUser();
  const sb = await createClient();
  const locations = (sb as unknown as { from: (t: string) => LocationTable }).from("meeting_locations");
  const { error } = await locations.delete().eq("meeting_id", meetingId).eq("owner_id", user.id);
  if (error) return { ok: false, error: "Não foi possível apagar a localização." };
  revalidatePath(`/meetings/${meetingId}`);
  revalidatePath("/meetings");
  return { ok: true };
}
