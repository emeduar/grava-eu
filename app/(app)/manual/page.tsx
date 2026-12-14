import type { Metadata } from "next";
import Link from "next/link";
import {
  BookOpen,
  CheckSquare,
  FileText,
  Lightbulb,
  Mic,
  Music,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Manual" };

type Section = {
  id: string;
  icon: LucideIcon;
  kicker: string;
  title: string;
  intro: string;
  steps: string[];
  tip?: string;
  video?: string;
  image: string;
  alt: string;
  phone?: boolean;
};

const SECTIONS: Section[] = [
  {
    id: "gravar",
    icon: Mic,
    kicker: "Passo 1",
    title: "Gravar uma conversa",
    intro: "Grave reuniões presenciais, ligações no viva-voz ou qualquer conversa, direto do computador ou do celular.",
    steps: [
      "Clique em Nova gravação (no menu) ou no botão vermelho Gravar (no celular).",
      "Dê um nome à conversa. Se deixar em branco, o app usa a data e a hora.",
      "Avise os participantes e marque a caixa de autorização.",
      "Toque no botão vermelho para começar. Use Pausar quando precisar.",
      "Durante a conversa, toque em Marcar momento importante e escreva uma nota.",
      "No fim, toque em Parar e salvar. A gravação vai para a nuvem sozinha.",
    ],
    tip: "A gravação fica guardada no aparelho enquanto você grava. Se a internet ou a bateria cair, nada se perde: o app oferece para enviar depois.",
    video: "/manual/video-gravar.mp4",
    image: "/manual/02-gravar.png",
    alt: "Tela de gravação do Grava Eu",
  },
  {
    id: "musica",
    icon: Music,
    kicker: "Dica",
    title: "Música e som ambiente",
    intro: "Para gravar música, palestras com som ou o ambiente como ele é, ligue o modo especial antes de começar.",
    steps: [
      "Na tela de gravação, marque Gravar música e som ambiente.",
      "O app grava em estéreo, com mais qualidade e sem mexer no volume.",
      "A transcrição funciona melhor com fala. Letras cantadas podem sair só em parte.",
    ],
    image: "/manual/13-celular-musica.png",
    alt: "Opção de gravar música e som ambiente no celular",
    phone: true,
  },
  {
    id: "conversa",
    icon: Sparkles,
    kicker: "Passo 2",
    title: "Resumo, ata e tarefas prontos",
    intro: "Em poucos minutos, o Grava Eu transcreve tudo e prepara os documentos da conversa.",
    steps: [
      "Abra Conversas e toque na conversa.",
      "Resumo: os pontos principais em poucas linhas.",
      "Transcrição: tudo o que foi dito, com quem falou e em que momento.",
      "Ata: o documento formal da reunião, pronto para aprovar e compartilhar.",
      "Plano de ação: as tarefas, com responsáveis e prazos.",
    ],
    tip: "Use Gerar documentos para criar de novo ou em outro formato, e Exportar para baixar em PDF ou Word.",
    video: "/manual/video-conversa.mp4",
    image: "/manual/04-conversa-resumo.png",
    alt: "Conversa aberta com o resumo executivo",
  },
  {
    id: "organizar",
    icon: Search,
    kicker: "Passo 3",
    title: "Encontrar e organizar",
    intro: "Ache qualquer coisa que foi dita, mesmo meses depois.",
    steps: [
      "Digite uma palavra na busca: o app procura no título e no que foi falado.",
      "Crie pastas (ex.: Clientes) e etiquetas (ex.: Contrato).",
      "Selecione várias conversas para mover, etiquetar ou exportar de uma vez.",
      "Use Favoritas, Arquivadas e Lixeira para manter tudo em ordem.",
    ],
    video: "/manual/video-buscar.mp4",
    image: "/manual/03-conversas.png",
    alt: "Lista de conversas com pastas e etiquetas",
  },
  {
    id: "tarefas",
    icon: CheckSquare,
    kicker: "Acompanhe",
    title: "Tarefas de todas as conversas",
    intro: "Todas as tarefas abertas num só lugar, com prioridade e prazo.",
    steps: ["Abra Tarefas no menu.", "Veja o que está pendente e de qual conversa veio cada tarefa."],
    image: "/manual/08-tarefas.png",
    alt: "Tela de tarefas",
  },
  {
    id: "importar",
    icon: Upload,
    kicker: "Já tem o áudio?",
    title: "Importar arquivos",
    intro: "Traga gravações do WhatsApp, do gravador do celular ou do Zoom, e até transcrições prontas.",
    steps: [
      "Abra Importar no menu.",
      "Arraste os arquivos ou toque para escolher. Dá para mandar vários de uma vez.",
      "O app avisa se o arquivo já foi enviado antes.",
    ],
    image: "/manual/09-importar.png",
    alt: "Central de importação",
  },
  {
    id: "celular",
    icon: Smartphone,
    kicker: "No bolso",
    title: "Use como app no celular",
    intro: "O Grava Eu funciona como um aplicativo, sem precisar de loja.",
    steps: [
      "No Android (Chrome): menu ⋮ e Adicionar à tela inicial.",
      "No iPhone (Safari): botão Compartilhar e Adicionar à Tela de Início.",
      "No iPhone, deixe o app aberto e a tela ligada durante a gravação.",
    ],
    video: "/manual/video-celular.mp4",
    image: "/manual/11-celular-inicio.png",
    alt: "Grava Eu no celular",
    phone: true,
  },
  {
    id: "perfil",
    icon: UserRound,
    kicker: "Sua conta",
    title: "Perfil, senha e plano",
    intro: "Ajuste seus dados e acompanhe quantos minutos já usou.",
    steps: [
      "Em Perfil, toque em Trocar senha para criar uma nova senha.",
      "Veja seu plano e o consumo de minutos no rodapé do menu.",
      "Chaves de API ligam o Grava Eu a outros assistentes de IA, como o Claude.",
    ],
    image: "/manual/10-perfil.png",
    alt: "Tela de perfil",
  },
];

const FAQ = [
  {
    q: "Quanto tempo demora para a transcrição ficar pronta?",
    a: "Normalmente de 1 a 2 minutos depois que a gravação chega na nuvem. Conversas longas levam um pouco mais.",
  },
  {
    q: "A gravação ficou baixa. O que faço?",
    a: "Deixe o celular perto de quem fala e sem nada cobrindo o microfone. O app já reforça e nivela o volume automaticamente.",
  },
  {
    q: "Posso gravar sem internet?",
    a: "Pode. A gravação fica salva no aparelho e é enviada quando a internet voltar.",
  },
  {
    q: "Quem pode ver minhas conversas?",
    a: "Só você. Cada conversa é privada e protegida. Para mostrar a alguém, use Compartilhar conversa.",
  },
];

export default function ManualPage() {
  return (
    <div className="space-y-12 pb-10">
      {/* Abertura */}
      <section className="from-primary relative overflow-hidden rounded-3xl bg-gradient-to-br to-[#3B1A0A] px-6 py-10 text-white md:px-10 md:py-14">
        <div className="absolute -top-16 -right-16 size-64 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <div className="absolute -bottom-24 left-1/3 size-72 rounded-full bg-[#EFA323]/30 blur-3xl" aria-hidden />
        <div className="relative max-w-2xl space-y-4">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm font-medium">
            <BookOpen className="size-4" aria-hidden /> Manual de utilização
          </span>
          <h1 className="text-3xl font-semibold tracking-tight md:text-5xl">Grave. Entenda. Aja.</h1>
          <p className="text-lg text-white/85">
            Tudo o que você precisa para tirar o máximo do Grava Eu, em poucos minutos, com vídeos e telas de verdade.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button asChild className="text-primary bg-white hover:bg-white/90">
              <Link href="/recording">
                <Mic className="size-4" aria-hidden /> Fazer minha primeira gravação
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="border-white/50 bg-transparent text-white hover:bg-white/10 hover:text-white"
            >
              <a href="#gravar">Ver o passo a passo</a>
            </Button>
          </div>
        </div>
      </section>

      {/* Em 3 passos */}
      <section aria-labelledby="tres-passos" className="space-y-4">
        <h2 id="tres-passos" className="text-xl font-semibold">
          Como funciona, em 3 passos
        </h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {[
            { icon: Mic, t: "Grave", d: "No computador ou no celular, com um toque." },
            { icon: Sparkles, t: "A IA trabalha", d: "Transcrição, resumo, ata e tarefas em minutos." },
            { icon: FileText, t: "Use e compartilhe", d: "Busque, exporte em PDF ou Word e acompanhe as tarefas." },
          ].map((s, i) => (
            <li key={s.t} className="bg-card relative rounded-2xl border p-5 shadow-sm">
              <span className="text-primary/15 absolute top-3 right-4 text-5xl font-bold" aria-hidden>
                {i + 1}
              </span>
              <s.icon className="text-primary mb-3 size-7" aria-hidden />
              <p className="font-semibold">{s.t}</p>
              <p className="text-muted-foreground text-sm">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Índice */}
      <nav aria-label="Assuntos do manual" className="flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="bg-card hover:border-primary hover:text-primary inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors"
          >
            <s.icon className="size-4" aria-hidden /> {s.title}
          </a>
        ))}
        <a
          href="#duvidas"
          className="bg-card hover:border-primary hover:text-primary inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors"
        >
          <Lightbulb className="size-4" aria-hidden /> Dúvidas
        </a>
      </nav>

      {/* Assuntos */}
      {SECTIONS.map((s, idx) => (
        <section
          key={s.id}
          id={s.id}
          aria-labelledby={`${s.id}-titulo`}
          className="grid scroll-mt-6 items-center gap-6 md:grid-cols-2 md:gap-10"
        >
          <div className={idx % 2 === 1 ? "md:order-2" : undefined}>
            <span className="text-primary text-sm font-semibold tracking-wide uppercase">{s.kicker}</span>
            <h2 id={`${s.id}-titulo`} className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <s.icon className="text-primary size-6" aria-hidden /> {s.title}
            </h2>
            <p className="text-muted-foreground mt-2">{s.intro}</p>
            <ol className="mt-4 space-y-2.5">
              {s.steps.map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span className="bg-primary text-primary-foreground mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            {s.tip ? (
              <p className="mt-4 flex gap-2 rounded-xl border border-[#EFA323]/40 bg-[#EFA323]/10 p-3 text-sm">
                <Lightbulb className="mt-0.5 size-4 shrink-0 text-[#B86E00]" aria-hidden /> {s.tip}
              </p>
            ) : null}
          </div>
          <Media section={s} />
        </section>
      ))}

      {/* Dúvidas */}
      <section id="duvidas" aria-labelledby="duvidas-titulo" className="scroll-mt-6 space-y-3">
        <h2 id="duvidas-titulo" className="text-2xl font-semibold tracking-tight">
          Dúvidas frequentes
        </h2>
        {FAQ.map((f) => (
          <details key={f.q} className="bg-card group rounded-2xl border p-4 open:shadow-sm">
            <summary className="cursor-pointer list-none font-medium marker:hidden">
              <span className="text-primary mr-2 inline-block transition-transform group-open:rotate-90">›</span>
              {f.q}
            </summary>
            <p className="text-muted-foreground mt-2 pl-5">{f.a}</p>
          </details>
        ))}
        <p className="text-muted-foreground flex items-center gap-2 pt-2 text-sm">
          <ShieldCheck className="text-primary size-4" aria-hidden /> Suas conversas são privadas: só você tem acesso.
        </p>
      </section>
    </div>
  );
}

function Media({ section: s }: { section: Section }) {
  const frame = s.phone
    ? "mx-auto w-full max-w-[280px] rounded-[2.2rem] border-[10px] border-[#1E120B] shadow-xl"
    : "w-full rounded-2xl border shadow-xl";
  return (
    <figure className="relative">
      <div
        className="from-primary/25 absolute -inset-3 -z-10 rounded-3xl bg-gradient-to-tr to-[#EFA323]/25 blur-xl"
        aria-hidden
      />
      {s.video ? (
        <video
          className={`${frame} bg-black`}
          width={s.phone ? 390 : 1280}
          height={s.phone ? 844 : 800}
          src={s.video}
          poster={s.image}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-label={`Vídeo: ${s.title}`}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={frame}
          src={s.image}
          alt={s.alt}
          width={s.phone ? 390 : 1280}
          height={s.phone ? 844 : 800}
          loading="lazy"
        />
      )}
      {s.video ? (
        <figcaption className="text-muted-foreground mt-2 text-center text-xs">Vídeo em repetição · sem som</figcaption>
      ) : null}
    </figure>
  );
}
