import type { Metadata } from "next";
import { Suspense } from "react";
import { ImportCenter } from "@/components/import/import-center";
import { PageHeader } from "@/components/layout/page-header";
import { SectionBoundary } from "@/components/ui/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/session";
import { getInterruptedUploads } from "@/lib/data/meetings";
import { getPlanLimits } from "@/lib/data/plan";

export const metadata: Metadata = { title: "Importar" };

export default function ImportPage() {
  return (
    <>
      <PageHeader
        title="Importar arquivos"
        description="Áudios do WhatsApp, ligações gravadas, gravadores de voz e vídeos de reuniões. O Grava Eu prepara tudo para transcrever."
      />
      <SectionBoundary label="a importação">
        <Suspense fallback={<Skeleton className="h-80 rounded-3xl" />}>
          <ImportLoader />
        </Suspense>
      </SectionBoundary>
    </>
  );
}

async function ImportLoader() {
  const user = await getCurrentUser();
  const [limits, interrupted] = await Promise.all([getPlanLimits(user), getInterruptedUploads(user)]);
  return <ImportCenter limits={limits} interrupted={interrupted} />;
}
