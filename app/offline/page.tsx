import { WifiOff } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export const metadata = { title: "Sem conexão" };

export default function OfflinePage() {
  return (
    <main id="conteudo" className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="flex max-w-sm flex-col items-center gap-4">
        <Logo />
        <span className="grid size-14 place-items-center rounded-full bg-muted">
          <WifiOff className="size-6 text-muted-foreground" aria-hidden />
        </span>
        <h1 className="text-xl font-semibold">Você está sem conexão</h1>
        <p className="text-muted-foreground">
          Assim que a internet voltar, o Grava Eu continua de onde parou.
        </p>
      </div>
    </main>
  );
}
