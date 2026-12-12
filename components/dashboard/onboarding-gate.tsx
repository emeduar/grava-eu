import { redirect } from "next/navigation";
import { PendingRecordings } from "@/components/recording/pending-recordings";
import { getCurrentUser } from "@/lib/auth/session";

/** Leva ao onboarding quem ainda não passou por ele e avisa sobre gravações não enviadas. */
export async function OnboardingGate() {
  const user = await getCurrentUser();
  if (!user.onboardingCompletedAt) redirect("/onboarding");
  return <PendingRecordings userId={user.id} compact />;
}
