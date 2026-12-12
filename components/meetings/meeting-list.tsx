import { ChevronRight, FileAudio, Mic, NotebookPen, Phone } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { MEETING_STATUS } from "@/lib/meeting-status";
import type { RecentMeeting } from "@/lib/data/dashboard";

const SOURCE_ICON = { recording: Mic, upload: FileAudio, call_import: Phone, note: NotebookPen } as const;

function describe(m: RecentMeeting, timeZone: string) {
  const date = new Date(m.startedAt ?? m.createdAt);
  const day = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone }).format(date);
  const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone })
    .format(date)
    .replace(":", "h");
  const parts = [day, time];
  if (m.durationSeconds) parts.push(`${Math.max(1, Math.round(m.durationSeconds / 60))} min`);
  return parts.join(" · ");
}

export function MeetingList({ meetings, timeZone }: { meetings: RecentMeeting[]; timeZone: string }) {
  return (
    <ul className="bg-card shadow-soft divide-y rounded-2xl border">
      {meetings.map((m) => {
        const Icon = SOURCE_ICON[m.source as keyof typeof SOURCE_ICON] ?? Mic;
        return (
          <li key={m.id}>
            <Link
              href={`/meetings/${m.id}`}
              prefetch
              className="hover:bg-muted/50 flex items-center gap-3 p-4 transition-colors first:rounded-t-2xl last:rounded-b-2xl"
            >
              <span className="bg-secondary text-primary grid size-10 shrink-0 place-items-center rounded-xl">
                <Icon className="size-[18px]" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{m.title}</p>
                <p className="text-muted-foreground text-[13px]">{describe(m, timeZone)}</p>
              </div>
              {m.status !== "ready" ? (
                <Badge variant={MEETING_STATUS[m.status]?.tone ?? "outline"}>
                  {MEETING_STATUS[m.status]?.label ?? m.status}
                </Badge>
              ) : null}
              <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
