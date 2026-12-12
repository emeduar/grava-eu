import Link from "next/link";
import { CheckSquare, FileText, Lock, Mic } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Waveform } from "@/components/brand/waveform";
import { Button } from "@/components/ui/button";

const FEATURES = [
  { icon: Mic, title: "Grave ou importe", text: "Reuniões presenciais, online, ligações gravadas e áudios do WhatsApp." },
  { icon: FileText, title: "Transcrição e ata", text: "Quem falou o quê, resumo executivo e ata formal em português." },
  { icon: CheckSquare, title: "Plano de ação", text: "Tarefas com responsáveis e prazos, prontas para acompanhar." },
  { icon: Lock, title: "Privacidade", text: "Seus dados isolados por conta, com consentimento registrado." },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-profundo text-gelo">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <nav aria-label="Acesso" className="flex items-center gap-2">
          <Button asChild variant="ghost" className="text-gelo hover:bg-white/10">
            <Link href="/login">Entrar</Link>
          </Button>
          <Button asChild variant="accent" className="hidden sm:inline-flex">
            <Link href="/signup">Criar conta grátis</Link>
          </Button>
        </nav>
      </header>

      <main id="conteudo">
        <section className="mx-auto flex max-w-6xl flex-col items-center px-5 pt-12 pb-20 text-center sm:px-8 md:pt-20">
          <Waveform className="mb-10 h-20 w-full max-w-sm text-limao" />
          <h1 className="max-w-3xl text-4xl leading-[1.08] font-semibold tracking-tight sm:text-6xl">
            Você conversa. <span className="text-limao">O Grava Eu organiza.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-gelo/75">
            Transforme reuniões, ligações e áudios em transcrições, atas e planos de ação — no celular ou no computador.
          </p>
          <div className="mt-10 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Button asChild variant="accent" size="lg" className="h-13 px-8 text-base">
              <Link href="/signup">Começar grátis</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-13 border-white/20 bg-transparent px-8 text-base text-gelo hover:bg-white/10">
              <Link href="/login">Já tenho conta</Link>
            </Button>
          </div>
          <p className="mt-4 text-sm text-gelo/60">120 minutos de transcrição por mês no plano Gratuito.</p>
        </section>

        <section aria-label="Recursos" className="bg-background text-foreground">
          <div className="mx-auto grid max-w-6xl gap-4 px-5 py-16 sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-2xl border bg-card p-6 shadow-soft">
                <span className="mb-4 grid size-11 place-items-center rounded-xl bg-accent text-accent-foreground">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h2 className="font-semibold">{title}</h2>
                <p className="mt-1.5 text-sm text-muted-foreground">{text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
      <footer className="bg-background py-8 text-center text-sm text-muted-foreground">© Grava Eu</footer>
    </div>
  );
}
