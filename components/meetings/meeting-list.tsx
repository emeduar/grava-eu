import { FileAudio, Mic, NotebookPen, Phone } from "lucide-react";
import type { RecentMeeting } from "@/lib/data/dashboard";

const SOURCE_ICON = { recording: Mic, upload: FileAudio, call_import: Phone, note: NotebookPen } as const;

function describe(m: RecentMeeting, timeZone: string) {
  const date = new Date(m.startedAt ?? m.createdAt);
  const day = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone }).format(date);
  const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone }).format(date).replace(":", "h");
  const parts = [day, time];
  if (m.durationSeconds) parts.push(`${Math.max(1, Math.round(m.durationSeconds / 60))} min`);
  return parts.join(" · ");
}

export function MeetingList({ meetings, timeZone }: { meetings: RecentMeeting[]; timeZone: string }) {
  return (
    <ul className="divide-y rounded-2xl border bg-card shadow-soft">
      {meetings.map((m) => {
        const Icon = SOURCE_ICON[m.source as keyof typeof SOURCE_ICON] ?? Mic;
        return (
          <li key={m.id} className="flex items-center gap-3 p-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
              <Icon className="size-[18px]" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium">{m.title}</p>
              <p className="text-[13px] text-muted-foreground">{describe(m, timeZone)}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
