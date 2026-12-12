import type { Metadata } from "next";
import Link from "next/link";
import { MessagesSquare, Upload } from "lucide-react";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { MeetingsBrowser } from "@/components/meetings/meetings-browser";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionBoundary } from "@/components/ui/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/session";
import { listFolders, listMeetings, listTags } from "@/lib/core/meetings";
import { hasActiveFilters, readFilterParams, toMeetingFilters, zoneOffset } from "@/lib/meeting-filters";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Conversas" };

export default function MeetingsPage(props: PageProps<"/meetings">) {
  return (
    <>
      <PageHeader
        title="Conversas"
        description="Busque, filtre e organize suas reuniões, ligações e áudios."
        action={
          <Button asChild variant="outline">
            <Link href="/import">
              <Upload aria-hidden /> Importar
            </Link>
          </Button>
        }
      />
      <SectionBoundary label="suas conversas">
        <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
          <MeetingsContent searchParams={props.searchParams} />
        </Suspense>
      </SectionBoundary>
    </>
  );
}

async function MeetingsContent({ searchParams }: { searchParams: PageProps<"/meetings">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = readFilterParams(await searchParams);
  const sb = await createClient();
  const [page, folders, tags] = await Promise.all([
    listMeetings(sb, user.id, toMeetingFilters(params, zoneOffset(user.timezone))),
    listFolders(sb, user.id),
    listTags(sb, user.id),
  ]);

  const isFirstVisit = page.total === 0 && !hasActiveFilters(params) && (params.view ?? "active") === "active";
  if (isFirstVisit && folders.length === 0) {
    return (
      <EmptyState
        icon={MessagesSquare}
        title="Você ainda não tem conversas"
        description="Grave uma reunião ou ligação. Depois de processada, ela aparece aqui com transcrição, resumo e plano de ação."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild variant="record">
              <Link href="/recording">Iniciar gravação</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/import">Importar arquivo</Link>
            </Button>
          </div>
        }
      />
    );
  }

  return <MeetingsBrowser page={page} folders={folders} tags={tags} params={params} timeZone={user.timezone} />;
}
