import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-5 text-center">
      <p className="text-primary text-sm font-semibold">Erro 404</p>
      <h1 className="mt-2 text-3xl font-semibold">Página não encontrada</h1>
      <p className="text-muted-foreground mt-3">O endereço pode ter mudado ou não existe mais.</p>
      <Button asChild className="mt-6"><Link href="/dashboard">Voltar ao início</Link></Button>
    </main>
  );
}
