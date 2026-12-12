"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Loader2, Mail, MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Field } from "@/components/auth/field";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { safeNextPath } from "@/lib/auth/routes";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage, loginSchema, magicLinkSchema, type LoginInput } from "@/lib/validation/auth";

export function LoginForm({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const target = safeNextPath(searchParams.get("next"));
  const callbackError = searchParams.get("error");
  const [showPassword, setShowPassword] = useState(false);
  const [magicSentTo, setMagicSentTo] = useState<string | null>(null);
  const [sendingMagic, setSendingMagic] = useState(false);

  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: LoginInput) {
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword(values);
    if (error) {
      toast.error(authErrorMessage(error));
      return;
    }
    router.replace(target);
    router.refresh();
  }

  async function sendMagicLink() {
    const parsed = magicLinkSchema.safeParse({ email: form.getValues("email") });
    if (!parsed.success) {
      form.setError("email", { message: parsed.error.issues[0]?.message ?? "E-mail inválido." });
      form.setFocus("email");
      return;
    }
    setSendingMagic(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: parsed.data.email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(target)}`,
      },
    });
    setSendingMagic(false);
    if (error) {
      toast.error(authErrorMessage(error));
      return;
    }
    setMagicSentTo(parsed.data.email);
  }

  if (magicSentTo) {
    return (
      <Alert variant="success">
        <MailCheck aria-hidden />
        <div className="space-y-2">
          <p className="font-medium">Confira seu e-mail</p>
          <p className="text-muted-foreground">
            Se existir uma conta para <strong className="text-foreground">{magicSentTo}</strong>, enviamos um link de acesso. Ele vale por 1 hora.
          </p>
          <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => setMagicSentTo(null)}>
            Voltar ao login
          </button>
        </div>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {callbackError ? (
        <Alert variant="error">
          <p>O link de acesso é inválido ou expirou. Entre novamente ou peça um novo link.</p>
        </Alert>
      ) : null}
      <OAuthButtons next={target} disabled={disabled} />
      <Separator label="ou com e-mail" />
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-4">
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
        <Field
          id="password"
          label="Senha"
          error={errors.password?.message}
          aside={
            <Link href="/forgot-password" className="text-[13px] text-primary underline-offset-4 hover:underline">
              Esqueci minha senha
            </Link>
          }
        >
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? "password-error" : undefined}
              className="pr-11"
              disabled={disabled}
              {...form.register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl text-muted-foreground hover:text-foreground"
            >
              {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={disabled || isSubmitting}>
          {isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Entrar
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          disabled={disabled || sendingMagic}
          onClick={sendMagicLink}
        >
          {sendingMagic ? <Loader2 className="animate-spin" aria-hidden /> : <Mail aria-hidden />}
          Receber link de acesso por e-mail
        </Button>
      </form>
    </div>
  );
}
