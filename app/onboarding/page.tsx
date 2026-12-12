import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Primeiros passos" };

export default function OnboardingPage() {
  return (
    <main id="conteudo" className="flex min-h-dvh flex-col px-5 py-8 sm:px-10">
      <div className="mb-10 w-fit">
        <Logo />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center pb-10">
        <Suspense fallback={<Skeleton className="h-96 rounded-3xl" />}>
          <OnboardingLoader />
        </Suspense>
      </div>
    </main>
  );
}

async function OnboardingLoader() {
  const user = await getCurrentUser();
  if (user.onboardingCompletedAt) redirect("/dashboard");
  return <OnboardingFlow initialName={user.fullName ?? ""} initialUse={user.primaryUse} />;
}
