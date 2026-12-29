"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { deleteMyAccount } from "@/app/(app)/profile/privacy-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function PrivacyControls() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-muted-foreground text-sm">Baixe seus dados em JSON. Os links de áudio da exportação valem por uma hora.</p>
        <Button asChild variant="outline"><a href="/api/account/export">Exportar meus dados</a></Button>
      </div>
      <div className="border-t pt-4">
        <h3 className="font-medium">Excluir minha conta</h3>
        <p className="text-muted-foreground mt-1 text-sm">A ação remove seu perfil, conversas e arquivos de áudio. Se você administra uma organização com outras pessoas, a administração será transferida para um membro.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="delete-password">Senha atual</Label><Input id="delete-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="delete-confirm">Digite EXCLUIR para confirmar</Label><Input id="delete-confirm" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} /></div>
        </div>
        <Button className="mt-3" variant="destructive" disabled={pending || !password || confirmation !== "EXCLUIR"} onClick={() => start(async () => {
          const result = await deleteMyAccount(password);
          if (!result.ok) { toast.error(result.error); return; }
          toast.success("Conta excluída.");
          router.replace("/");
          router.refresh();
        })}>Excluir conta permanentemente</Button>
      </div>
    </div>
  );
}
