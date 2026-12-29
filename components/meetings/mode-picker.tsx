"use client";

import { Lightbulb, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setMeetingMode } from "@/lib/actions/documents";
import { CAPTURE_MODES, CAPTURE_MODE_LIST, type CaptureMode } from "@/lib/capture-modes";
import { cn } from "@/lib/utils";

const ICONS: Record<CaptureMode, typeof Users> = { meeting: Users, ideas: Lightbulb };

/**
 * "O que foi isso?": escolhe o modo da gravação. Trocar o modo de uma conversa
 * já transcrita gera de novo o resultado (ex.: lista de ideias).
 */
export function ModePicker({
  meetingId,
  mode,
  canEdit = true,
  title = "O que foi isso?",
  onChanged,
}: {
  meetingId: string;
  mode: CaptureMode;
  canEdit?: boolean;
  title?: string;
  onChanged?: (mode: CaptureMode) => void;
}) {
  const router = useRouter();
  const [value, setValue] = useState<CaptureMode>(mode);
  const [pending, start] = useTransition();

  function choose(next: CaptureMode) {
    if (next === value || !canEdit) return;
    const prev = value;
    setValue(next);
    start(async () => {
      const res = await setMeetingMode(meetingId, next);
      if (!res.ok) {
        setValue(prev);
        toast.error("Não foi possível mudar o tipo agora. Tente de novo.");
        return;
      }
      toast.success(
        next === "ideas" ? "Pronto: vamos organizar como Ideias." : "Pronto: vamos gerar resumo, ata e tarefas.",
      );
      onChanged?.(next);
      router.refresh();
    });
  }

  return (
    <fieldset className="space-y-2" disabled={!canEdit || pending}>
      <legend className="text-sm font-semibold">{title}</legend>
      <div role="radiogroup" aria-label={title} className="grid grid-cols-2 gap-2 sm:max-w-md">
        {CAPTURE_MODE_LIST.map((m) => {
          const Icon = ICONS[m];
          const selected = value === m;
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => choose(m)}
              className={cn(
                "bg-card focus-visible:ring-ring flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed",
                selected ? "border-primary bg-secondary ring-primary ring-1" : "hover:bg-muted",
              )}
            >
              <Icon
                className={cn("mt-0.5 size-5 shrink-0", selected ? "text-primary" : "text-muted-foreground")}
                aria-hidden
              />
              <span className="min-w-0">
                <span className="block font-medium">{CAPTURE_MODES[m].label}</span>
                <span className="text-muted-foreground block text-xs leading-snug">{CAPTURE_MODES[m].result}</span>
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
