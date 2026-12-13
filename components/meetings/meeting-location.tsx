"use client";

import { MapPin, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { clearMeetingLocation } from "@/lib/actions/location";

/** Onde a conversa foi gravada. Só o dono vê; dá para apagar. */
export function MeetingLocation({
  meetingId,
  label,
  city,
  mapUrl,
  accuracy,
}: {
  meetingId: string;
  label: string | null;
  city: string | null;
  mapUrl: string;
  accuracy: number | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <MapPin className="size-4 shrink-0" aria-hidden />
      <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="text-foreground min-w-0 underline-offset-4 hover:underline">
        {label ?? city ?? "Ver no mapa"}
      </a>
      {accuracy ? <span className="text-xs">(precisão de ~{Math.round(accuracy)} m)</span> : null}
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await clearMeetingLocation(meetingId);
            if (!r.ok) {
              toast.error(r.error);
              return;
            }
            toast.success("Localização apagada desta conversa.");
            router.refresh();
          })
        }
      >
        <Trash2 aria-hidden /> Apagar local
      </Button>
    </div>
  );
}
