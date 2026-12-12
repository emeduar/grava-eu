import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Greeting } from "@/components/dashboard/greeting";
import { OnboardingGate } from "@/components/dashboard/onboarding-gate";
import { RecentMeetings } from "@/components/dashboard/recent-meetings";
import { RecordHero } from "@/components/dashboard/record-hero";
import { TaskSummary } from "@/components/dashboard/task-summary";
import { UsageCard } from "@/components/dashboard/usage-card";
import { SectionBoundary } from "@/components/ui/section-error";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Início" };

export default function DashboardPage() {
  return (
    <div className="space-y-6 md:space-y-8">
      <Suspense fallback={null}>
        <OnboardingGate />
      </Suspense>
      <Suspense
        fallback={
          <div className="space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-52" />
          </div>
        }
      >
        <Greeting />
      </Suspense>

      <div className="grid gap-6 md:grid-cols-[1.4fr_1fr] md:items-start md:gap-8">
        <div className="space-y-6">
          <RecordHero />
          <SectionBoundary label="suas tarefas">
            <Suspense fallback={<div className="grid grid-cols-2 gap-3"><Skeleton className="h-[74px] rounded-2xl" /><Skeleton className="h-[74px] rounded-2xl" /></div>}>
              <TaskSummary />
            </Suspense>
          </SectionBoundary>
        </div>
        <SectionBoundary label="seu consumo">
          <Suspense fallback={<Skeleton className="h-[164px] rounded-2xl" />}>
            <UsageCard />
          </Suspense>
        </SectionBoundary>
      </div>

      <section aria-labelledby="recentes" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="recentes" className="text-lg font-semibold">
            Conversas recentes
          </h2>
          <Link href="/meetings" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
            Ver todas
          </Link>
        </div>
        <SectionBoundary label="suas conversas">
          <Suspense fallback={<Skeleton className="h-48 rounded-2xl" />}>
            <RecentMeetings />
          </Suspense>
        </SectionBoundary>
      </section>
    </div>
  );
}
