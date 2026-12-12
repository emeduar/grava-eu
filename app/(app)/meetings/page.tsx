import type { Metadata } from "next";
import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { MeetingList } from "@/components/meetings/meeting-list";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionBoundary } from "@/components/ui/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/session";
import { getRecentMeetings } from "@/lib/data/dashboard";

export const metadata: Metadata = { title: "Conversas" };

export default function MeetingsPage() {
  return (
    <>
      <PageHeader title="Conversas" description="Todas as suas reuniões, ligações e áudios em um só lugar." />
      <SectionBoundary label="suas conversas">
        <Suspense fallback={<Skeleton className="h-72 rounded-2xl" />}>
          <MeetingsContent />
        </Suspense>
      </SectionBoundary>
    </>
  );
}

async function MeetingsContent() {
  const user = await getCurrentUser();
  const meetings = await getRecentMeetings(user, 50);
  if (meetings.length === 0) {
    return (
      <EmptyState
        icon={MessagesSquare}
        title="Você ainda não tem conversas"
        description="Grave uma reunião ou ligação. Depois de processada, ela aparece aqui com transcrição, resumo e plano de ação."
        action={
          <Button asChild variant="record">
            <Link href="/recording">Iniciar gravação</Link>
          </Button>
        }
      />
    );
  }
  return <MeetingList meetings={meetings} timeZone={user.timezone} />;
}
