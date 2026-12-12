"use client";

import { MapPin } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setSaveLocation } from "@/app/(app)/profile/actions";

/** Interruptor: registrar ou não a localização nas novas gravações. */
export function LocationSetting({ enabled }: { enabled: boolean }) {
  const [on, setOn] = useState(enabled);
  const [pending, start] = useTransition();
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        role="switch"
        className="accent-primary mt-1 size-5 shrink-0"
        checked={on}
        disabled={pending}
        aria-describedby="location-help"
        onChange={(e) => {
          const next = e.target.checked;
          setOn(next);
          start(async () => {
            const r = await setSaveLocation(next);
            if (!r.ok) {
              setOn(!next);
              toast.error(r.error);
              return;
            }
            toast.success(next ? "As novas gravações vão guardar a localização." : "Localização desligada.");
          });
        }}
      />
      <span className="space-y-1">
        <span className="flex items-center gap-1.5 font-medium">
          <MapPin className="size-4" aria-hidden /> Salvar a localização das gravações
        </span>
        <span id="location-help" className="text-muted-foreground block text-[13px]">
          Ao começar a gravar, o navegador pede permissão e guardamos onde a gravação foi feita. Só você vê. Dá para
          apagar o local de cada conversa.
        </span>
      </span>
    </label>
  );
}
