"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { changeMyPassword } from "@/app/(app)/profile/privacy-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ChangePasswordForm() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, start] = useTransition();
  return (
    <form className="max-w-lg space-y-4" onSubmit={(event) => { event.preventDefault(); start(async () => {
      const result = await changeMyPassword({ currentPassword, password, confirm });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Senha atualizada.");
      setCurrentPassword(""); setPassword(""); setConfirm(""); router.refresh();
    }); }}>
      <div className="space-y-1"><Label htmlFor="current-password">Senha atual</Label><Input id="current-password" type="password" autoComplete="current-password" minLength={1} required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="new-password">Nova senha</Label><Input id="new-password" type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(e) => setPassword(e.target.value)} /><p className="text-muted-foreground text-xs">12 caracteres ou mais, com maiúsculas, minúsculas, números e símbolos.</p></div>
      <div className="space-y-1"><Label htmlFor="confirm-password">Confirme a nova senha</Label><Input id="confirm-password" type="password" autoComplete="new-password" minLength={12} required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div>
      <Button type="submit" disabled={pending || !currentPassword || !password || !confirm}>Atualizar senha</Button>
    </form>
  );
}
