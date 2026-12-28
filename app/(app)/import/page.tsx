import type { Metadata } from "next";
import { Suspense } from "react";
import { ImportCenter } from "@/components/import/import-center";
import { TranscriptImport } from "@/components/import/transcript-import";
import { PageHeader } from "@/components/layout/page-header";
import { SectionBoundary } from "@/components/ui/section-error";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getCurrentUser } from "@/lib/auth/session";
import { getInterruptedUploads } from "@/lib/data/meetings";
import { getUsageSummary } from "@/lib/data/dashboard";
import { getPlanLimits } from "@/lib/data/plan";

export const metadata: Metadata = { title: "Importar" };

export default function ImportPage() {
  return (
    <>
      <PageHeader
        title="Importar arquivos"
        description="Áudios do WhatsApp, ligações gravadas, gravadores de voz, vídeos de reuniões ou transcrições prontas."
      />
      <Tabs defaultValue="media" className="space-y-5">
        <TabsList aria-label="O que importar">
          <TabsTrigger value="media">Áudio ou vídeo</TabsTrigger>
          <TabsTrigger value="transcript">Transcrição pronta</TabsTrigger>
        </TabsList>
        <TabsContent value="media">
          <SectionBoundary label="a importação">
            <Suspense fallback={<Skeleton className="h-80 rounded-3xl" />}>
              <ImportLoader />
            </Suspense>
          </SectionBoundary>
        </TabsContent>
        <TabsContent value="transcript">
          <TranscriptImport />
        </TabsContent>
      </Tabs>
    </>
  );
}

async function ImportLoader() {
  const user = await getCurrentUser();
  const [limits, interrupted, usage] = await Promise.all([
    getPlanLimits(user),
    getInterruptedUploads(user),
    getUsageSummary(user),
  ]);
  return <ImportCenter limits={limits} interrupted={interrupted} usage={usage} />;
}
