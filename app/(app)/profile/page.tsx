import type { Metadata } from "next";
import { LogOut } from "lucide-react";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { ApiKeys } from "@/components/profile/api-keys";
import { LocationSetting } from "@/components/profile/location-setting";
import { ProfileForm } from "@/components/profile/profile-form";
import { PrivacyControls } from "@/components/profile/privacy-controls";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser, initials } from "@/lib/auth/session";
import { getApiKeys } from "@/lib/data/api-keys";
import { getSaveLocation } from "@/lib/data/preferences";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Perfil" };

const PROVIDER_LABEL: Record<string, string> = { email: "E-mail", google: "Google", azure: "Microsoft" };

export default function ProfilePage() {
  return (
    <>
      <PageHeader title="Perfil" description="Seus dados, aparência e acesso." />
      <div className="space-y-6">
        <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
          <ProfileContent />
        </Suspense>

        <Card>
          <CardHeader>
            <CardTitle>Chaves de API e assistentes de IA</CardTitle>
            <CardDescription>
              Conecte o Grava Eu a outros sistemas ou a um assistente de IA (MCP). Cada chave age com as suas permissões.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<Skeleton className="h-24 rounded-xl" />}>
              <ApiKeysContent />
            </Suspense>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Histórico</CardTitle>
            <CardDescription>Veja tudo o que você criou, alterou e excluiu, com data e hora.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href="/history">Ver histórico</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Senha</CardTitle>
            <CardDescription>Troque a senha usada para entrar com e-mail e senha.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href="/profile/password">Trocar senha</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Privacidade e dados</CardTitle><CardDescription>Exporte uma cópia dos seus dados ou exclua a conta.</CardDescription></CardHeader>
          <CardContent><PrivacyControls /></CardContent>
        </Card>

        <Suspense fallback={null}>
          <AdminCard />
        </Suspense>

        <Card>
          <CardHeader>
            <CardTitle>Localização</CardTitle>
            <CardDescription>Registre onde cada gravação foi feita.</CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<Skeleton className="h-12 rounded-xl" />}>
              <LocationContent />
            </Suspense>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Aparência</CardTitle>
            <CardDescription>Escolha o tema claro, escuro ou siga o do seu aparelho.</CardDescription>
          </CardHeader>
          <CardContent>
            <ThemeToggle />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sessão</CardTitle>
            <CardDescription>Encerre o acesso neste aparelho.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action="/auth/signout" method="post">
              <Button type="submit" variant="outline">
                <LogOut aria-hidden /> Sair da conta
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

async function ProfileContent() {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, display_name, phone, company, job_title, city, created_at")
    .eq("id", user.id)
    .maybeSingle();

  return (
    <Card>
      <CardHeader className="flex-row items-center gap-4 space-y-0">
        <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-primary text-lg font-semibold text-primary-foreground">
          {user.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatarUrl} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            initials(user)
          )}
        </span>
        <div className="min-w-0 space-y-1">
          <CardTitle className="truncate text-lg">{user.fullName ?? user.email}</CardTitle>
          <CardDescription className="truncate">{user.email}</CardDescription>
          <div className="flex flex-wrap gap-1.5">
            {user.providers.map((p) => (
              <Badge key={p} variant="outline">
                {PROVIDER_LABEL[p] ?? p}
              </Badge>
            ))}
            {user.organizationName ? <Badge>{user.organizationName}</Badge> : null}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <ProfileForm
          defaults={{
            fullName: profile?.full_name ?? "",
            displayName: profile?.display_name ?? "",
            phone: profile?.phone ?? "",
            company: profile?.company ?? "",
            jobTitle: profile?.job_title ?? "",
            city: profile?.city ?? "",
          }}
        />
      </CardContent>
    </Card>
  );
}

async function ApiKeysContent() {
  const user = await getCurrentUser();
  const keys = await getApiKeys(user);
  return <ApiKeys keys={keys} timeZone={user.timezone} origin={publicEnv.appUrl.replace(/\/$/, "")} />;
}

async function LocationContent() {
  const user = await getCurrentUser();
  return <LocationSetting enabled={await getSaveLocation(user)} />;
}

async function AdminCard() {
  const user = await getCurrentUser();
  if (!user.isPlatformAdmin) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Administração</CardTitle>
        <CardDescription>Usuários, perfis e uso do Grava Eu. Só administradores veem este cartão.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <Link href="/admin">Abrir o painel de administração</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
