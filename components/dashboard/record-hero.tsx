import Link from "next/link";
import { Upload, Users } from "lucide-react";
import { Waveform } from "@/components/brand/waveform";

export function RecordHero() {
  return (
    <section
      aria-labelledby="record-hero-title"
      className="bg-profundo text-gelo shadow-soft dark:bg-petroleo/60 relative overflow-hidden rounded-3xl px-6 pt-8 pb-7 dark:ring-1 dark:ring-white/10"
    >
      <div
        aria-hidden
        className="bg-petroleo dark:bg-limao/10 pointer-events-none absolute -top-24 -right-20 size-72 rounded-full blur-3xl"
      />
      <div className="relative flex flex-col items-center gap-6 text-center">
        <Waveform className="text-limao h-16 w-full max-w-xs" />
        <h2 id="record-hero-title" className="text-xl font-semibold tracking-tight">
          Grave sua voz, ideias e histórias
        </h2>
        <Link
          href="/recording?modo=ideias&iniciar=1"
          aria-label="Gravar agora com um toque (modo Ideias)"
          className="group bg-limao text-profundo focus-visible:ring-limao focus-visible:ring-offset-profundo inline-flex h-14 items-center gap-3 rounded-full pr-7 pl-3 text-[15px] font-semibold tracking-wide shadow-lg transition-transform hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-offset-2 active:scale-[0.98]"
        >
          <span className="bg-record grid size-9 place-items-center rounded-full">
            <span className="size-3 rounded-full bg-white" />
          </span>
          GRAVAR AGORA
        </Link>
        <p className="text-gelo/70 text-sm">Um toque e já está gravando. No fim, a IA organiza suas ideias.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link
            href="/recording?modo=reuniao"
            className="text-gelo inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ring-1 ring-white/25 transition-colors hover:bg-white/10"
          >
            <Users className="size-4" aria-hidden /> Gravar reunião ou ligação
          </Link>
          <Link
            href="/import"
            className="text-gelo inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ring-1 ring-white/25 transition-colors hover:bg-white/10"
          >
            <Upload className="size-4" aria-hidden /> Importar áudio ou vídeo
          </Link>
        </div>
      </div>
    </section>
  );
}
