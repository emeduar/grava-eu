import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Recorder } from "@/components/recording/recorder";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Gravar" };

export default function RecordingPage() {
  return (
    <>
      <PageHeader title="Nova gravação" description="Toque no botão vermelho para começar. Você pode pausar a qualquer momento." />
      <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
        <RecorderLoader />
      </Suspense>
    </>
  );
}

async function RecorderLoader() {
  const user = await getCurrentUser();
  return <Recorder organizationId={user.organizationId} userId={user.id} />;
}
