-- =============================================================================
-- Grava Eu — Etapa 1: identidade, organizações, planos e segurança (RLS)
-- Todos os instantes em timestamptz (UTC). Todas as tabelas com RLS ativo.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;

-- Esquema privado para funções auxiliares (não exposto pela API do PostgREST)
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
-- Perfis da spec 3.3. "Superadministrador" é da plataforma (profiles.is_platform_admin);
-- os demais são por organização.
create type public.org_role as enum ('admin', 'manager', 'member', 'guest');
create type public.subscription_status as enum ('active', 'trialing', 'past_due', 'canceled');
create type public.theme_preference as enum ('light', 'dark', 'system');

-- -----------------------------------------------------------------------------
-- Utilidades
-- -----------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Planos (limites ficam no banco, não no código — spec 30.4/30.5)
-- -----------------------------------------------------------------------------
create table public.plans (
  id text primary key,
  name text not null,
  price_cents integer not null default 0 check (price_cents >= 0),
  currency text not null default 'BRL',
  monthly_minutes integer not null check (monthly_minutes >= 0),
  storage_bytes bigint not null check (storage_bytes >= 0),
  audio_retention_days integer check (audio_retention_days is null or audio_retention_days > 0),
  max_file_bytes bigint not null,
  max_duration_seconds integer not null,
  max_batch_files integer not null default 50,
  per_seat boolean not null default false,
  is_public boolean not null default true,
  phase smallint not null default 1,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger plans_updated_at before update on public.plans
  for each row execute function private.set_updated_at();

insert into public.plans
  (id, name, price_cents, monthly_minutes, storage_bytes, audio_retention_days, max_file_bytes, max_duration_seconds, max_batch_files, per_seat, phase, sort_order)
values
  ('free',       'Gratuito', 0,    120,  2::bigint   * 1024 * 1024 * 1024, 30,   1024::bigint * 1024 * 1024, 4 * 3600, 50, false, 1, 1),
  ('pro',        'Pro',      3900, 1200, 50::bigint  * 1024 * 1024 * 1024, null, 1024::bigint * 1024 * 1024, 4 * 3600, 50, false, 1, 2),
  ('team',       'Equipe',   2900, 1500, 100::bigint * 1024 * 1024 * 1024, null, 1024::bigint * 1024 * 1024, 4 * 3600, 50, true,  2, 3),
  ('enterprise', 'Empresa',  0,    0,    0,                                null, 1024::bigint * 1024 * 1024, 4 * 3600, 50, true,  3, 4);

-- -----------------------------------------------------------------------------
-- Organizações e membros
-- -----------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  slug text unique,
  is_personal boolean not null default false,
  plan_id text not null default 'free' references public.plans (id),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger organizations_updated_at before update on public.organizations
  for each row execute function private.set_updated_at();

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.org_role not null default 'member',
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index organization_members_user_idx on public.organization_members (user_id);
create trigger organization_members_updated_at before update on public.organization_members
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Perfis (spec 3.2)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email extensions.citext,
  full_name text check (full_name is null or char_length(full_name) <= 120),
  display_name text check (display_name is null or char_length(display_name) <= 60),
  avatar_url text,
  phone text check (phone is null or char_length(phone) <= 30),
  company text check (company is null or char_length(company) <= 120),
  job_title text check (job_title is null or char_length(job_title) <= 120),
  department text check (department is null or char_length(department) <= 120),
  locale text not null default 'pt-BR',
  timezone text not null default 'America/Sao_Paulo',
  primary_use text,
  default_organization_id uuid references public.organizations (id) on delete set null,
  is_platform_admin boolean not null default false,
  onboarding_completed_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  theme public.theme_preference not null default 'system',
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger user_preferences_updated_at before update on public.user_preferences
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Dispositivos (spec 17.3) — histórico de dispositivos usados pelo usuário
-- -----------------------------------------------------------------------------
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  label text,
  platform text,
  browser text,
  is_pwa boolean not null default false,
  user_agent text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index devices_user_idx on public.devices (user_id);
create trigger devices_updated_at before update on public.devices
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Assinaturas e consumo (MVP: só consumo, sem cobrança)
-- -----------------------------------------------------------------------------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations (id) on delete cascade,
  plan_id text not null references public.plans (id),
  status public.subscription_status not null default 'active',
  current_period_start timestamptz not null default date_trunc('month', now()),
  current_period_end timestamptz not null default (date_trunc('month', now()) + interval '1 month'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function private.set_updated_at();

create table public.usage_metrics (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  period_start date not null,
  transcription_seconds bigint not null default 0 check (transcription_seconds >= 0),
  storage_bytes bigint not null default 0 check (storage_bytes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, period_start)
);
create trigger usage_metrics_updated_at before update on public.usage_metrics
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Auditoria (spec 17). Escrita apenas por função SECURITY DEFINER.
-- -----------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations (id) on delete set null,
  user_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity_type text,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index audit_logs_org_created_idx on public.audit_logs (organization_id, created_at desc);
create index audit_logs_user_created_idx on public.audit_logs (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Funções de autorização (SECURITY DEFINER evita recursão de RLS)
-- -----------------------------------------------------------------------------
create or replace function private.is_org_member(org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.has_org_role(org uuid, roles public.org_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org
      and m.user_id = (select auth.uid())
      and m.role = any (roles)
  );
$$;

create or replace function private.shares_org_with(other_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members mine
    join public.organization_members theirs on theirs.organization_id = mine.organization_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = other_user
  );
$$;

grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.has_org_role(uuid, public.org_role[]) to authenticated;
grant execute on function private.shares_org_with(uuid) to authenticated;

-- Registro de auditoria chamável pelo app (o usuário só registra eventos dele mesmo)
create or replace function public.log_event(
  p_action text,
  p_organization_id uuid default null,
  p_entity_type text default null,
  p_entity_id uuid default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated';
  end if;
  if p_organization_id is not null and not private.is_org_member(p_organization_id) then
    raise exception 'not a member of organization';
  end if;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  values (p_organization_id, (select auth.uid()), left(p_action, 100), p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb));
end;
$$;
revoke all on function public.log_event(text, uuid, text, uuid, jsonb) from public, anon;
grant execute on function public.log_event(text, uuid, text, uuid, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- Novo usuário: perfil + organização pessoal + preferências + plano Gratuito
-- (spec 30.1 — organização pessoal automática)
-- -----------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_name text;
begin
  v_name := nullif(trim(coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    ''
  )), '');

  insert into public.organizations (name, is_personal, plan_id, created_by)
  values (coalesce(v_name, split_part(new.email, '@', 1), 'Minha conta'), true, 'free', new.id)
  returning id into v_org_id;

  insert into public.organization_members (organization_id, user_id, role)
  values (v_org_id, new.id, 'admin');

  insert into public.profiles (id, email, full_name, display_name, avatar_url, default_organization_id)
  values (
    new.id,
    new.email,
    v_name,
    split_part(coalesce(v_name, ''), ' ', 1),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture'),
    v_org_id
  );

  insert into public.user_preferences (user_id) values (new.id);
  insert into public.subscriptions (organization_id, plan_id) values (v_org_id, 'free');

  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id)
  values (v_org_id, new.id, 'user.signed_up', 'user', new.id);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Mantém o e-mail do perfil em sincronia com o Auth
create or replace function private.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

-- Usuário não pode se promover a superadministrador nem trocar o próprio id
create or replace function private.protect_profile_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.role()) = 'authenticated' then
    new.is_platform_admin := old.is_platform_admin;
    new.email := old.email;
  end if;
  return new;
end;
$$;

create trigger profiles_protect_columns before update on public.profiles
  for each row execute function private.protect_profile_columns();

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.plans enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.devices enable row level security;
alter table public.subscriptions enable row level security;
alter table public.usage_metrics enable row level security;
alter table public.audit_logs enable row level security;

-- Planos: catálogo público de leitura
create policy "plans_read_public" on public.plans
  for select to anon, authenticated using (is_public);

-- Organizações: membros leem; admins atualizam. Criação/exclusão por fluxo de servidor.
create policy "organizations_select_members" on public.organizations
  for select to authenticated using (private.is_org_member(id));
create policy "organizations_update_admins" on public.organizations
  for update to authenticated
  using (private.has_org_role(id, array['admin']::public.org_role[]))
  with check (private.has_org_role(id, array['admin']::public.org_role[]));

-- Membros: quem é da organização vê os colegas; admins gerenciam (convites na Fase 2)
create policy "members_select_same_org" on public.organization_members
  for select to authenticated using (private.is_org_member(organization_id));
create policy "members_insert_admins" on public.organization_members
  for insert to authenticated
  with check (private.has_org_role(organization_id, array['admin']::public.org_role[]));
create policy "members_update_admins" on public.organization_members
  for update to authenticated
  using (private.has_org_role(organization_id, array['admin']::public.org_role[]))
  with check (private.has_org_role(organization_id, array['admin']::public.org_role[]));
create policy "members_delete_admins_or_self" on public.organization_members
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or private.has_org_role(organization_id, array['admin']::public.org_role[])
  );

-- Perfis: o próprio usuário lê e edita; colegas de organização apenas leem
create policy "profiles_select_self_or_colleague" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or private.shares_org_with(id));
create policy "profiles_update_self" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Preferências: somente o dono
create policy "preferences_select_own" on public.user_preferences
  for select to authenticated using (user_id = (select auth.uid()));
create policy "preferences_update_own" on public.user_preferences
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Dispositivos: somente o dono
create policy "devices_select_own" on public.devices
  for select to authenticated using (user_id = (select auth.uid()));
create policy "devices_insert_own" on public.devices
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "devices_update_own" on public.devices
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "devices_delete_own" on public.devices
  for delete to authenticated using (user_id = (select auth.uid()));

-- Assinatura e consumo: leitura pelos membros; escrita só pelo servidor (service_role)
create policy "subscriptions_select_members" on public.subscriptions
  for select to authenticated using (private.is_org_member(organization_id));
create policy "usage_select_members" on public.usage_metrics
  for select to authenticated using (private.is_org_member(organization_id));

-- Auditoria: usuário vê os próprios eventos; admins veem os da organização. Sem escrita direta.
create policy "audit_select_own_or_admin" on public.audit_logs
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (organization_id is not null and private.has_org_role(organization_id, array['admin']::public.org_role[]))
  );

-- Privilégios: anon não acessa nada além do catálogo de planos
revoke all on all tables in schema public from anon;
grant select on public.plans to anon;
