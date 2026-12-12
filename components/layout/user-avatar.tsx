import Link from "next/link";
import { getCurrentUser, initials } from "@/lib/auth/session";

export async function UserAvatar() {
  const user = await getCurrentUser();
  return (
    <Link
      href="/profile"
      aria-label="Abrir perfil"
      className="grid size-9 place-items-center overflow-hidden rounded-full bg-primary text-[13px] font-semibold text-primary-foreground"
    >
      {user.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.avatarUrl} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        initials(user)
      )}
    </Link>
  );
}
