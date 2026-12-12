"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { reverseGeocode } from "@/lib/location/geocode";
import { createClient } from "@/lib/supabase/server";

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
  const { data, error } = await sb
    .from("meetings")
    .update({
      location_lat: lat,
      location_lng: lng,
      location_accuracy_m: accuracy ?? null,
      location_label: place.label,
      location_city: place.city,
      location_captured_at: capturedAt ?? new Date().toISOString(),
    })
    .eq("id", meetingId)
    .eq("owner_id", user.id)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Não foi possível salvar a localização." };
  revalidatePath(`/meetings/${meetingId}`);
  return { ok: true };
}

/** Apaga a localização de uma conversa. */
export async function clearMeetingLocation(meetingId: string): Promise<Result> {
  if (!z.uuid().safeParse(meetingId).success) return { ok: false, error: "Conversa inválida." };
  const user = await getCurrentUser();
  const sb = await createClient();
  const { data, error } = await sb
    .from("meetings")
    .update({
      location_lat: null,
      location_lng: null,
      location_accuracy_m: null,
      location_label: null,
      location_city: null,
      location_captured_at: null,
    })
    .eq("id", meetingId)
    .eq("owner_id", user.id)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Não foi possível apagar a localização." };
  revalidatePath(`/meetings/${meetingId}`);
  revalidatePath("/meetings");
  return { ok: true };
}
