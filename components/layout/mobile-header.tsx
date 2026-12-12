import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export function MobileHeader({ avatar }: { avatar: React.ReactNode }) {
  return (
    <header className="pt-safe sticky top-0 z-30 border-b bg-nav backdrop-blur-xl md:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <Link href="/dashboard" aria-label="Grava Eu — início" className="rounded-lg">
          <Logo />
        </Link>
        {avatar}
      </div>
    </header>
  );
}
