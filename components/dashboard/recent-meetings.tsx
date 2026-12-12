import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { MeetingList } from "@/components/meetings/meeting-list";
import { EmptyState } from "@/components/ui/empty-state";
import { getCurrentUser } from "@/lib/auth/session";
import { getRecentMeetings } from "@/lib/data/dashboard";

export async function RecentMeetings() {
  const user = await getCurrentUser();
  const meetings = await getRecentMeetings(user);
  if (meetings.length === 0) {
    return (
      <EmptyState
        icon={MessagesSquare}
        title="Nenhuma conversa ainda"
        description="Suas reuniões e ligações gravadas aparecem aqui, com transcrição, resumo e tarefas."
        action={
          <Link href="/recording" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
            Fazer a primeira gravação
          </Link>
        }
      />
    );
  }
  return <MeetingList meetings={meetings} timeZone={user.timezone} />;
}
