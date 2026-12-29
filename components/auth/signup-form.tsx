"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, MailCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Field } from "@/components/auth/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage, signupSchema, type SignupInput } from "@/lib/validation/auth";

export function SignupForm({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null);
  const form = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { fullName: "", email: "", password: "", acceptTerms: false as unknown as true },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: SignupInput) {
    const supabase = createClient();
    const { data, error } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        data: { full_name: values.fullName },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
      },
    });
    if (error) {
      toast.error(authErrorMessage(error));
      return;
    }
    if (data.session) {
      router.replace("/dashboard");
      router.refresh();
      return;
    }
    setConfirmEmail(values.email);
  }

  if (confirmEmail) {
    return (
      <Alert variant="success">
        <MailCheck aria-hidden />
        <div className="space-y-1">
          <p className="font-medium">Falta só confirmar seu e-mail</p>
          <p className="text-muted-foreground">
            Enviamos um link para <strong className="text-foreground">{confirmEmail}</strong>. Abra o e-mail para ativar sua conta.
          </p>
        </div>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-4">
        <Field id="fullName" label="Nome completo" error={errors.fullName?.message}>
          <Input
            id="fullName"
            autoComplete="name"
            aria-invalid={!!errors.fullName}
            aria-describedby={errors.fullName ? "fullName-error" : undefined}
            disabled={disabled}
            {...form.register("fullName")}
          />
        </Field>
        <Field id="email" label="E-mail" error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="voce@empresa.com.br"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "email-error" : undefined}
            disabled={disabled}
            {...form.register("email")}
          />
        </Field>
        <Field id="password" label="Senha" error={errors.password?.message} hint="Use 12 caracteres ou mais, com maiúsculas, minúsculas, números e símbolos.">
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? "password-error" : "password-hint"}
            disabled={disabled}
            {...form.register("password")}
          />
        </Field>
        <div className="space-y-1.5">
          <label className="flex items-start gap-3 text-sm text-muted-foreground">
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 rounded accent-primary"
              aria-invalid={!!errors.acceptTerms}
              disabled={disabled}
              {...form.register("acceptTerms")}
            />
            <span>
              Li e aceito os <a className="text-primary underline" href="/termos" target="_blank" rel="noreferrer">Termos de uso</a> e a <a className="text-primary underline" href="/privacidade" target="_blank" rel="noreferrer">Política de privacidade</a>, e entendo que devo avisar os participantes antes de gravar uma conversa.
            </span>
          </label>
          {errors.acceptTerms ? (
            <p role="alert" className="text-[13px] text-destructive">
              {errors.acceptTerms.message}
            </p>
          ) : null}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={disabled || isSubmitting}>
          {isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Criar conta grátis
        </Button>
      </form>
    </div>
  );
}
