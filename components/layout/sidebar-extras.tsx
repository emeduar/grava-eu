import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { SidebarLink } from "@/components/layout/sidebar-link";
import { getCurrentUser, initials } from "@/lib/auth/session";
import { getUsageSummary } from "@/lib/data/dashboard";

/** Link para o painel de administração (só para administradores). */
export async function SidebarAdminItem() {
  const user = await getCurrentUser();
  if (!user.isPlatformAdmin) return null;
  return <SidebarLink href="/admin" label="Administração" icon={ShieldCheck} />;
}

/** Rodapé do menu: consumo do plano e a pessoa logada. */
export async function SidebarFooter() {
  const user = await getCurrentUser();
  const usage = await getUsageSummary(user).catch(() => null);
  const used = usage ? Math.floor(usage.minutesUsedSeconds / 60) : 0;
  const limit = usage ? Math.floor(usage.minutesLimitSeconds / 60) : 0;
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const name = user.displayName ?? user.fullName ?? user.email;

  return (
    <>
      {usage ? (
        <Link href="/dashboard" className="block rounded-xl bg-white/5 p-3 hover:bg-white/10">
          <span className="flex items-center justify-between text-xs">
            <span className="font-medium">{usage.planName}</span>
            <span className="text-white/60">
              {used.toLocaleString("pt-BR")} de {limit.toLocaleString("pt-BR")} min
            </span>
          </span>
          <span
            className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/10"
            role="progressbar"
            aria-label="Minutos de transcrição usados"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span className={pct >= 90 ? "bg-record block h-full" : "bg-accent block h-full"} style={{ width: `${pct}%` }} />
          </span>
        </Link>
      ) : null}
      <Link href="/profile" className="flex items-center gap-3 rounded-xl p-2 hover:bg-white/5">
        <span className="bg-accent text-accent-foreground grid size-9 shrink-0 place-items-center overflow-hidden rounded-full text-[13px] font-semibold">
          {user.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatarUrl} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            initials(user)
          )}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{name}</span>
          <span className="block truncate text-xs text-white/55">{user.email}</span>
        </span>
      </Link>
    </>
  );
}
