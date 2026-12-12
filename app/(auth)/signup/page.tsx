import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { ConfigNotice } from "@/components/auth/config-notice";
import { SignupForm } from "@/components/auth/signup-form";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Criar conta" };

export default function SignupPage() {
  return (
    <AuthShell
      title="Crie sua conta"
      subtitle="Grátis para começar: 120 minutos de transcrição por mês."
      footer={
        <>
          Já tem conta?{" "}
          <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      <ConfigNotice />
      <SignupForm disabled={!isSupabaseConfigured()} />
    </AuthShell>
  );
}
