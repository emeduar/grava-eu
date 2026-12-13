import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Recorder } from "@/components/recording/recorder";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/session";
import { getPlanLimits } from "@/lib/data/plan";
import { getSaveLocation } from "@/lib/data/preferences";

export const metadata: Metadata = { title: "Gravar" };

export default function RecordingPage() {
  return (
    <>
      <PageHeader
        title="Nova gravação"
        description="Toque no botão vermelho para começar. Tudo é salvo no aparelho enquanto você grava."
        action={
          <Link href="/import" className="text-primary text-sm font-medium underline-offset-4 hover:underline">
            Já tem o arquivo? Importar
          </Link>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
        <RecorderLoader />
      </Suspense>
    </>
  );
}

async function RecorderLoader() {
  const user = await getCurrentUser();
  const [limits, saveLocation] = await Promise.all([getPlanLimits(user), getSaveLocation(user)]);
  return (
    <Recorder
      organizationId={user.organizationId}
      userId={user.id}
      maxDurationSeconds={limits.maxDurationSeconds}
      saveLocation={saveLocation}
      liveTranscription={Boolean(process.env.DEEPGRAM_API_KEY?.trim())}
    />
  );
}
