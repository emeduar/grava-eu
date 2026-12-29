import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { ChangePasswordForm } from "@/components/profile/change-password-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Trocar senha" };
export default function ChangePasswordPage() {
  return <><PageHeader title="Trocar senha" description="Confirme sua senha atual para proteger a sessão." /><Card><CardHeader><CardTitle>Atualizar senha</CardTitle><CardDescription>Precisamos confirmar sua senha atual antes de salvar a nova.</CardDescription></CardHeader><CardContent><ChangePasswordForm /></CardContent></Card></>;
}
