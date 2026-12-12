import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Waveform } from "@/components/brand/waveform";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(520px,46%)]">
      <aside className="relative hidden overflow-hidden bg-profundo p-12 text-gelo lg:flex lg:flex-col lg:justify-between">
        <Link href="/" className="w-fit rounded-lg text-gelo">
          <Logo />
        </Link>
        <div className="space-y-8">
          <Waveform className="h-24 justify-start text-limao" />
          <p className="max-w-md text-4xl leading-tight font-semibold tracking-tight">
            Você conversa.
            <br />
            <span className="text-limao">O Grava Eu organiza.</span>
          </p>
          <p className="max-w-md text-base text-gelo/75">
            Reuniões, ligações e áudios viram transcrição, ata e plano de ação — com privacidade e no seu idioma.
          </p>
        </div>
        <p className="text-sm text-gelo/60">Seus dados ficam protegidos e isolados por conta.</p>
        <div aria-hidden className="pointer-events-none absolute -right-32 -bottom-32 size-96 rounded-full bg-petroleo blur-3xl" />
      </aside>

      <main id="conteudo" className="flex flex-col px-5 py-8 sm:px-10">
        <Link href="/" className="mb-10 w-fit rounded-lg lg:hidden">
          <Logo />
        </Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center">
          <div className="mb-7 space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {subtitle ? <p className="text-muted-foreground">{subtitle}</p> : null}
          </div>
          {children}
          {footer ? <div className="mt-8 text-center text-sm text-muted-foreground">{footer}</div> : null}
        </div>
      </main>
    </div>
  );
}
