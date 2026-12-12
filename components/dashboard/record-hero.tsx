import Link from "next/link";
import { Waveform } from "@/components/brand/waveform";

export function RecordHero() {
  return (
    <section
      aria-labelledby="record-hero-title"
      className="relative overflow-hidden rounded-3xl bg-profundo px-6 pt-8 pb-7 text-gelo shadow-soft dark:bg-petroleo/60 dark:ring-1 dark:ring-white/10"
    >
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-20 size-72 rounded-full bg-petroleo blur-3xl dark:bg-limao/10" />
      <div className="relative flex flex-col items-center gap-6 text-center">
        <Waveform className="h-16 w-full max-w-xs text-limao" />
        <h2 id="record-hero-title" className="sr-only">
          Nova gravação
        </h2>
        <Link
          href="/recording"
          className="group inline-flex h-14 items-center gap-3 rounded-full bg-limao pr-7 pl-3 text-[15px] font-semibold tracking-wide text-profundo shadow-lg transition-transform hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-limao focus-visible:ring-offset-2 focus-visible:ring-offset-profundo active:scale-[0.98]"
        >
          <span className="grid size-9 place-items-center rounded-full bg-record">
            <span className="size-3 rounded-full bg-white" />
          </span>
          INICIAR GRAVAÇÃO
        </Link>
        <p className="text-sm text-gelo/70">Reuniões, ligações, aulas ou ideias rápidas.</p>
      </div>
    </section>
  );
}
