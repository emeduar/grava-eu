import { firstName, getCurrentUser } from "@/lib/auth/session";
import { greeting, longDate } from "@/lib/format";

export async function Greeting() {
  const user = await getCurrentUser();
  const now = new Date();
  return (
    <div className="space-y-1">
      <p className="text-sm text-muted-foreground">{longDate(now, user.timezone)}</p>
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
        {greeting(now, user.timezone)}, {firstName(user)}!
      </h1>
      <p className="text-muted-foreground">O que vamos registrar hoje?</p>
    </div>
  );
}
