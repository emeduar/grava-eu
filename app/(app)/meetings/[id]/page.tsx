import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Suspense } from "react";
import { MeetingLocation } from "@/components/meetings/meeting-location";
import { MeetingOrganizer } from "@/components/meetings/meeting-organizer";
import { MeetingWorkspace } from "@/components/meetings/meeting-workspace";
import { Badge } from "@/components/ui/badge";
import { SectionBoundary } from "@/components/ui/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/session";
import { getMeeting, listFolders, listTags } from "@/lib/core/meetings";
import { createClient } from "@/lib/supabase/server";
import { getMeetingDetail, type MeetingDetail } from "@/lib/data/meetings";
import { getMeetingDocuments } from "@/lib/data/documents";
import { aiConfigStatus } from "@/lib/ai/provider";
import { transcriptionConfigStatus } from "@/lib/transcription";
import { formatBytes, SOURCE_LABELS, type ImportSource } from "@/lib/media/formats";
import { meetingStatusText } from "@/lib/meeting-status";
import { formatClock } from "@/lib/audio/recorder";
import { mapUrl } from "@/lib/location/map-url";

export const metadata: Metadata = { title: "Conversa" };

export default function MeetingPage({ params }: PageProps<"/meetings/[id]">) {
  return (
    <>
      <Link
        href="/meetings"
        className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-1.5 text-sm font-medium"
      >
        <ArrowLeft className="size-4" aria-hidden /> Conversas
      </Link>
      <SectionBoundary label="esta conversa">
        <Suspense
          fallback={
            <div className="space-y-4">
              <Skeleton className="h-9 w-72" />
              <Skeleton className="h-56 rounded-2xl" />
            </div>
          }
        >
          <MeetingContent params={params} />
        </Suspense>
      </SectionBoundary>
    </>
  );
}

async function MeetingContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const meeting = await getMeetingDetail(user, id);
  if (!meeting) notFound();
  const sb = await createClient();
  const [docs, core, folders, tags] = await Promise.all([
    getMeetingDocuments(user, id, meeting.isOwner),
    getMeeting(sb, user.id, id),
    meeting.isOwner ? listFolders(sb, user.id) : Promise.resolve([]),
    meeting.isOwner ? listTags(sb, user.id) : Promise.resolve([]),
  ]);
  const services = { transcription: transcriptionConfigStatus().ready, ai: aiConfigStatus(process.env).configured };
  return (
    <div className="space-y-6">
      <Header meeting={meeting} timeZone={user.timezone} />
      <MeetingOrganizer
        meetingId={id}
        isOwner={meeting.isOwner}
        hasTranscript={Boolean(docs.transcript)}
        isFavorite={core.isFavorite}
        archived={Boolean(core.archivedAt)}
        folderId={core.folderId}
        tags={core.tags}
        allFolders={folders}
        allTags={tags}
      />
      <MeetingWorkspace meeting={meeting} docs={docs} services={services} timeZone={user.timezone} />
      <Details meeting={meeting} timeZone={user.timezone} />
    </div>
  );
}

function fmtDate(iso: string | null, timeZone: string) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(iso));
}

function Header({ meeting, timeZone }: { meeting: MeetingDetail; timeZone: string }) {
  const st = meetingStatusText(meeting.status, meeting.source, meeting.recording?.status);
  const source = meeting.recording
    ? SOURCE_LABELS[meeting.recording.source as ImportSource]
    : meeting.source === "transcript"
      ? "Transcrição importada"
      : null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={st.tone}>{st.label}</Badge>
        {meeting.recording?.kind === "recording" ? (
          <Badge variant="outline">Gravado no app</Badge>
        ) : source ? (
          <Badge variant="outline">{source}</Badge>
        ) : null}
      </div>
      <h1 className="text-2xl font-semibold tracking-tight md:text-[28px]">{meeting.title}</h1>
      <p className="text-muted-foreground">
        {fmtDate(meeting.startedAt ?? meeting.createdAt, timeZone)}
        {meeting.durationSeconds ? ` · ${formatClock(meeting.durationSeconds)}` : ""}
      </p>
      {meeting.location ? (
        <MeetingLocation
          meetingId={meeting.id}
          label={meeting.location.label}
          city={meeting.location.city}
          accuracy={meeting.location.accuracy}
          mapUrl={mapUrl(meeting.location.lat, meeting.location.lng)}
        />
      ) : null}
    </div>
  );
}

function Details({ meeting, timeZone }: { meeting: MeetingDetail; timeZone: string }) {
  const r = meeting.recording;
  if (!r) return null;
  const rows: [string, string][] = [
    ["Nome original", r.originalFilename ?? "—"],
    ["Origem", r.kind === "recording" ? "Gravado no Grava Eu" : (SOURCE_LABELS[r.source as ImportSource] ?? r.source)],
    ["Formato", r.mimeType],
    ["Tamanho", formatBytes(r.sizeBytes)],
    ["Duração", r.durationSeconds ? formatClock(r.durationSeconds) : "calculando…"],
    ["Data da gravação", fmtDate(r.recordedAt, timeZone)],
    ["Data da importação", fmtDate(r.importedAt, timeZone)],
    ...(r.audioExpiresAt ? [[r.audioDeletedAt ? "Áudio apagado em" : "Retenção de áudio até", fmtDate(r.audioDeletedAt ?? r.audioExpiresAt, timeZone)] as [string, string]] : []),
    ["Dispositivo", r.deviceLabel ?? "—"],
    [
      "Verificação de integridade",
      r.verified === true ? "Conferido (SHA-256)" : r.verified === false ? "Diferente do original" : "Pendente",
    ],
  ];
  return (
    <details className="bg-card shadow-soft rounded-2xl border p-5">
      <summary className="cursor-pointer font-semibold">Detalhes do arquivo</summary>
      <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="break-words">{v}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
