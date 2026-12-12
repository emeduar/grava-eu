import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export const metadata: Metadata = { title: "Nova senha" };

export default function ResetPasswordPage() {
  return (
    <AuthShell title="Crie uma nova senha" subtitle="Escolha uma senha que você não usa em outros serviços.">
      <ResetPasswordForm />
    </AuthShell>
  );
}
