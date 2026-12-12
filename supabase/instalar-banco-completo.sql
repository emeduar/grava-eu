-- Grava Eu: instalação completa do banco (todas as migrations até agora).
-- Cole tudo no SQL Editor do Supabase e clique em Run. Rode uma única vez em um projeto vazio.
begin;

-- ===== 20261212000001_core_identity.sql =====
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

-- ===== 20261212000002_meetings_tasks_base.sql =====
-- =============================================================================
-- Grava Eu — Etapa 1: base de conversas, tarefas e consentimento de gravação.
-- As próximas etapas ampliam estas tabelas (gravações, transcrições, atas...).
-- =============================================================================

create type public.meeting_source as enum ('recording', 'upload', 'call_import', 'note');
create type public.meeting_status as enum ('draft', 'recording', 'uploaded', 'queued', 'awaiting_quota', 'processing', 'ready', 'failed');
create type public.task_status as enum ('todo', 'in_progress', 'waiting', 'done', 'canceled');
create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');

-- Conversas (reuniões, ligações importadas, áudios, notas)
create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'Nova conversa' check (char_length(title) between 1 and 200),
  source public.meeting_source not null default 'recording',
  status public.meeting_status not null default 'draft',
  started_at timestamptz,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  is_favorite boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index meetings_org_created_idx on public.meetings (organization_id, created_at desc) where deleted_at is null;
create index meetings_owner_idx on public.meetings (owner_id);
create trigger meetings_updated_at before update on public.meetings
  for each row execute function private.set_updated_at();

-- Tarefas do plano de ação
create table public.action_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  meeting_id uuid references public.meetings (id) on delete set null,
  created_by uuid not null references auth.users (id) on delete cascade,
  assignee_id uuid references auth.users (id) on delete set null,
  assignee_name text,
  title text not null check (char_length(title) between 1 and 300),
  description text,
  status public.task_status not null default 'todo',
  priority public.task_priority not null default 'medium',
  due_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index action_items_org_status_idx on public.action_items (organization_id, status, due_at);
create index action_items_meeting_idx on public.action_items (meeting_id);
create trigger action_items_updated_at before update on public.action_items
  for each row execute function private.set_updated_at();

-- Consentimento de gravação (spec 30.6)
create table public.recording_consents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  meeting_id uuid references public.meetings (id) on delete set null,
  notice_text text not null,
  notice_version text not null,
  device_id uuid references public.devices (id) on delete set null,
  user_agent text,
  confirmed_at timestamptz not null default now()
);
create index recording_consents_user_idx on public.recording_consents (user_id, confirmed_at desc);

-- -----------------------------------------------------------------------------
-- RLS
-- Regra do MVP: o dono vê e altera o que é dele; admins e gestores da
-- organização leem o conteúdo da organização. Convidados (guest) só verão
-- conteúdo compartilhado explicitamente (compartilhamento entra em etapa futura).
-- -----------------------------------------------------------------------------
alter table public.meetings enable row level security;
alter table public.action_items enable row level security;
alter table public.recording_consents enable row level security;

create policy "meetings_select" on public.meetings
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or private.has_org_role(organization_id, array['admin', 'manager']::public.org_role[])
  );
create policy "meetings_insert_own" on public.meetings
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and private.has_org_role(organization_id, array['admin', 'manager', 'member']::public.org_role[])
  );
create policy "meetings_update_own" on public.meetings
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and private.is_org_member(organization_id));
create policy "meetings_delete_own" on public.meetings
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy "tasks_select" on public.action_items
  for select to authenticated
  using (
    created_by = (select auth.uid())
    or assignee_id = (select auth.uid())
    or private.has_org_role(organization_id, array['admin', 'manager']::public.org_role[])
  );
create policy "tasks_insert_own" on public.action_items
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.has_org_role(organization_id, array['admin', 'manager', 'member']::public.org_role[])
  );
create policy "tasks_update_owner_or_assignee" on public.action_items
  for update to authenticated
  using (created_by = (select auth.uid()) or assignee_id = (select auth.uid()))
  with check (private.is_org_member(organization_id));
create policy "tasks_delete_owner" on public.action_items
  for delete to authenticated using (created_by = (select auth.uid()));

-- Consentimentos: registro imutável; o usuário cria e lê os seus
create policy "consents_select_own" on public.recording_consents
  for select to authenticated using (user_id = (select auth.uid()));
create policy "consents_insert_own" on public.recording_consents
  for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_org_member(organization_id));

revoke all on public.meetings, public.action_items, public.recording_consents from anon;

-- ===== 20261212000003_capture_import.sql =====
-- =============================================================================
-- Grava Eu — Etapa 2: captura e importação.
-- Gravações/arquivos (recordings), notas e marcações (notes), fila de
-- processamento (processing_jobs / processing_errors) e Storage privado.
--
-- Regras:
-- * O usuário NÃO escreve direto em recordings nem em processing_jobs: tudo
--   passa por funções que validam limites do plano, duplicidade e integridade.
-- * O worker (Trigger.dev ou worker local) usa a chave service_role e as
--   funções claim/finish/fail_processing_job. Nenhuma rota da Vercel processa
--   mídia (spec 30.2).
-- * Os blocos da gravação ficam no IndexedDB do aparelho até o envio ser
--   confirmado (spec 5.2); por isso não há tabela audio_chunks no servidor.
-- =============================================================================

create type public.recording_kind as enum ('recording', 'import');
create type public.recording_status as enum ('uploading', 'uploaded', 'processing', 'ready', 'failed');
create type public.import_source as enum ('device', 'whatsapp', 'phone_call', 'voice_recorder', 'telegram', 'video_call', 'other');
create type public.job_kind as enum ('extract_audio', 'transcribe', 'identify_speakers', 'summarize', 'generate_minutes', 'extract_tasks');
create type public.job_status as enum ('queued', 'running', 'succeeded', 'failed', 'awaiting_quota', 'canceled');
create type public.note_kind as enum ('note', 'bookmark');

-- -----------------------------------------------------------------------------
-- Arquivos de áudio/vídeo (gravados no app ou importados) — spec 6.5
-- -----------------------------------------------------------------------------
create table public.recordings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  kind public.recording_kind not null,
  status public.recording_status not null default 'uploading',
  source public.import_source not null default 'device',
  storage_path text not null unique,
  audio_path text,
  original_filename text check (original_filename is null or char_length(original_filename) <= 255),
  mime_type text not null check (mime_type ~ '^(audio|video)/[a-z0-9.+-]+$'),
  size_bytes bigint not null check (size_bytes > 0),
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  verified_sha256 boolean,
  recorded_at timestamptz,
  imported_at timestamptz not null default now(),
  uploaded_at timestamptz,
  device_label text check (device_label is null or char_length(device_label) <= 200),
  original_device text check (original_device is null or char_length(original_device) <= 200),
  external_id text check (external_id is null or char_length(external_id) <= 200),
  language text not null default 'pt-BR',
  peaks jsonb,
  processing_options jsonb not null default '{"transcribe": true, "identify_speakers": true, "summary": true, "minutes": true, "action_plan": true}'::jsonb,
  client_ref text check (client_ref is null or char_length(client_ref) <= 100),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recordings_meeting_idx on public.recordings (meeting_id);
create index recordings_owner_hash_idx on public.recordings (owner_id, sha256) where deleted_at is null;
create index recordings_org_idx on public.recordings (organization_id) where deleted_at is null;
create unique index recordings_owner_client_ref_key on public.recordings (owner_id, client_ref) where client_ref is not null;
create trigger recordings_updated_at before update on public.recordings
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Notas e marcações feitas durante a gravação ou depois
-- -----------------------------------------------------------------------------
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  kind public.note_kind not null default 'note',
  offset_seconds numeric(10, 2) not null default 0 check (offset_seconds >= 0),
  body text check (body is null or char_length(body) <= 2000),
  client_ref text check (client_ref is null or char_length(client_ref) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'bookmark' or (body is not null and char_length(trim(body)) > 0))
);
create index notes_meeting_idx on public.notes (meeting_id, offset_seconds);
alter table public.notes add constraint notes_meeting_client_ref_key unique (meeting_id, client_ref);
create trigger notes_updated_at before update on public.notes
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Fila de processamento (spec 30.2): cada etapa idempotente, com retentativas
-- -----------------------------------------------------------------------------
create table public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  recording_id uuid references public.recordings (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  kind public.job_kind not null,
  status public.job_status not null default 'queued',
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 3 check (max_attempts between 1 and 10),
  run_after timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  last_error text,
  external_run_id text,
  idempotency_key text not null unique,
  payload jsonb not null default '{}'::jsonb,
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index processing_jobs_ready_idx on public.processing_jobs (kind, run_after) where status = 'queued';
create index processing_jobs_meeting_idx on public.processing_jobs (meeting_id, created_at);
create trigger processing_jobs_updated_at before update on public.processing_jobs
  for each row execute function private.set_updated_at();

create table public.processing_errors (
  id bigint generated always as identity primary key,
  job_id uuid not null references public.processing_jobs (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  attempt integer not null,
  error_code text not null,
  message text,
  created_at timestamptz not null default now()
);
create index processing_errors_job_idx on public.processing_errors (job_id, created_at);

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.recordings enable row level security;
alter table public.notes enable row level security;
alter table public.processing_jobs enable row level security;
alter table public.processing_errors enable row level security;

create or replace function private.can_read_meeting(p_meeting uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.meetings m
    where m.id = p_meeting
      and (
        m.owner_id = (select auth.uid())
        or private.has_org_role(m.organization_id, array['admin', 'manager']::public.org_role[])
      )
  );
$$;
grant execute on function private.can_read_meeting(uuid) to authenticated;

create policy "recordings_select" on public.recordings
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or private.has_org_role(organization_id, array['admin', 'manager']::public.org_role[])
  );

create policy "notes_select" on public.notes
  for select to authenticated using (private.can_read_meeting(meeting_id));
create policy "notes_insert_own_meeting" on public.notes
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.meetings m
      where m.id = meeting_id and m.owner_id = (select auth.uid()) and m.organization_id = notes.organization_id
    )
  );
create policy "notes_update_own" on public.notes
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy "notes_delete_own" on public.notes
  for delete to authenticated using (author_id = (select auth.uid()));

create policy "jobs_select" on public.processing_jobs
  for select to authenticated using (private.can_read_meeting(meeting_id));
create policy "job_errors_select" on public.processing_errors
  for select to authenticated
  using (exists (select 1 from public.processing_jobs j where j.id = job_id and private.can_read_meeting(j.meeting_id)));

revoke all on public.recordings, public.notes, public.processing_jobs, public.processing_errors from anon;
revoke insert, update, delete on public.recordings, public.processing_jobs, public.processing_errors from authenticated;

-- -----------------------------------------------------------------------------
-- Funções auxiliares
-- -----------------------------------------------------------------------------

-- Plano vigente da organização (limites ficam no banco — spec 30.4)
create or replace function private.org_plan(p_org uuid)
returns public.plans
language sql
stable
security definer
set search_path = ''
as $$
  select p.* from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.organization_id = p_org
  union all
  select p.* from public.plans p where p.id = 'free'
  limit 1;
$$;

create or replace function private.safe_extension(p_filename text, p_mime text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    nullif(lower(substring(coalesce(p_filename, '') from '\.([A-Za-z0-9]{1,5})$')), ''),
    case
      when p_mime like '%webm%' then 'webm'
      when p_mime like '%ogg%' or p_mime like '%opus%' then 'ogg'
      when p_mime like '%mp4%' or p_mime like '%m4a%' or p_mime like '%aac%' then 'm4a'
      when p_mime like '%mpeg%' then 'mp3'
      when p_mime like '%wav%' then 'wav'
      else 'bin'
    end
  );
$$;

-- Período atual de consumo da organização
create or replace function private.current_period_start(p_org uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.current_period_start::date from public.subscriptions s where s.organization_id = p_org),
    date_trunc('month', now())::date
  );
$$;

-- -----------------------------------------------------------------------------
-- 1) Registrar envio: valida plano, duplicidade e cria conversa + arquivo
-- -----------------------------------------------------------------------------
create or replace function public.register_upload(
  p_kind public.recording_kind,
  p_title text,
  p_filename text,
  p_mime_type text,
  p_size_bytes bigint,
  p_sha256 text default null,
  p_source public.import_source default 'device',
  p_recorded_at timestamptz default null,
  p_duration_seconds integer default null,
  p_client_ref text default null,
  p_allow_duplicate boolean default false,
  p_device_label text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org uuid;
  v_plan public.plans;
  v_used bigint;
  v_existing public.recordings;
  v_dup record;
  v_meeting uuid;
  v_rec uuid := gen_random_uuid();
  v_path text;
  v_mime text := lower(trim(coalesce(p_mime_type, '')));
  v_hash text := lower(nullif(trim(coalesce(p_sha256, '')), ''));
  v_title text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select default_organization_id into v_org from public.profiles where id = v_uid;
  if v_org is null or not private.has_org_role(v_org, array['admin', 'manager', 'member']::public.org_role[]) then
    raise exception 'no_organization' using errcode = '42501';
  end if;

  if v_mime !~ '^(audio|video)/[a-z0-9.+-]+$' then
    raise exception 'unsupported_type' using errcode = '22023';
  end if;

  v_plan := private.org_plan(v_org);
  if p_size_bytes is null or p_size_bytes <= 0 then
    raise exception 'empty_file' using errcode = '22023';
  end if;
  if p_size_bytes > v_plan.max_file_bytes then
    raise exception 'file_too_large' using errcode = '22023', detail = v_plan.max_file_bytes::text;
  end if;
  if p_duration_seconds is not null and p_duration_seconds > v_plan.max_duration_seconds then
    raise exception 'too_long' using errcode = '22023', detail = v_plan.max_duration_seconds::text;
  end if;

  -- Retomada: mesma gravação local (client_ref) ou mesmo arquivo ainda em envio
  if p_client_ref is not null then
    select * into v_existing from public.recordings
    where owner_id = v_uid and client_ref = p_client_ref and deleted_at is null;
  end if;
  if v_existing.id is null and v_hash is not null then
    select * into v_existing from public.recordings
    where owner_id = v_uid and sha256 = v_hash and status = 'uploading' and deleted_at is null
    order by created_at desc limit 1;
  end if;
  if v_existing.id is not null then
    return jsonb_build_object(
      'recording_id', v_existing.id, 'meeting_id', v_existing.meeting_id,
      'storage_path', v_existing.storage_path, 'status', v_existing.status,
      'duplicate', false, 'resumed', true
    );
  end if;

  -- Duplicidade por hash (spec 6.3)
  if v_hash is not null and not coalesce(p_allow_duplicate, false) then
    select r.meeting_id, m.title, r.created_at into v_dup
    from public.recordings r join public.meetings m on m.id = r.meeting_id
    where r.owner_id = v_uid and r.sha256 = v_hash and r.deleted_at is null and m.deleted_at is null
      and r.status <> 'failed'
    order by r.created_at limit 1;
    if found then
      return jsonb_build_object(
        'duplicate', true, 'meeting_id', v_dup.meeting_id,
        'title', v_dup.title, 'created_at', v_dup.created_at
      );
    end if;
  end if;

  -- Armazenamento do plano (spec 30.5): bloqueia novos envios quando cheio
  select coalesce(sum(size_bytes), 0) into v_used
  from public.recordings where organization_id = v_org and deleted_at is null and status <> 'failed';
  if v_plan.storage_bytes > 0 and v_used + p_size_bytes > v_plan.storage_bytes then
    raise exception 'storage_full' using errcode = '53100';
  end if;

  v_title := left(coalesce(nullif(trim(p_title), ''),
    case when p_kind = 'recording' then 'Gravação' else coalesce(nullif(trim(p_filename), ''), 'Arquivo importado') end), 200);

  insert into public.meetings (organization_id, owner_id, title, source, status, started_at, duration_seconds)
  values (
    v_org, v_uid, v_title,
    case when p_kind = 'recording' then 'recording'::public.meeting_source
         when p_source = 'phone_call' then 'call_import'::public.meeting_source
         else 'upload'::public.meeting_source end,
    'draft', coalesce(p_recorded_at, now()), p_duration_seconds
  )
  returning id into v_meeting;

  v_path := v_org::text || '/' || v_uid::text || '/' || v_rec::text || '/original.' || private.safe_extension(p_filename, v_mime);

  insert into public.recordings (
    id, organization_id, owner_id, meeting_id, kind, status, source, storage_path,
    original_filename, mime_type, size_bytes, duration_seconds, sha256, recorded_at,
    device_label, client_ref
  ) values (
    v_rec, v_org, v_uid, v_meeting, p_kind, 'uploading', coalesce(p_source, 'device'), v_path,
    left(p_filename, 255), v_mime, p_size_bytes, p_duration_seconds, v_hash, p_recorded_at,
    left(p_device_label, 200), p_client_ref
  );

  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  values (v_org, v_uid, case when p_kind = 'recording' then 'recording.registered' else 'import.registered' end,
          'recording', v_rec, jsonb_build_object('size', p_size_bytes, 'source', p_source, 'mime', v_mime));

  return jsonb_build_object(
    'recording_id', v_rec, 'meeting_id', v_meeting, 'storage_path', v_path,
    'status', 'uploading', 'duplicate', false, 'resumed', false
  );
end;
$$;
revoke all on function public.register_upload from public, anon;
grant execute on function public.register_upload to authenticated;

-- -----------------------------------------------------------------------------
-- 2) Concluir envio: confere o arquivo no Storage e cria o processamento
-- -----------------------------------------------------------------------------
create or replace function public.complete_upload(p_recording_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_rec public.recordings;
  v_size bigint;
  v_job uuid;
  v_period date;
begin
  select * into v_rec from public.recordings where id = p_recording_id and owner_id = v_uid and deleted_at is null;
  if v_rec.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if v_rec.status = 'uploading' then
    select (o.metadata ->> 'size')::bigint into v_size
    from storage.objects o where o.bucket_id = 'recordings' and o.name = v_rec.storage_path;
    if v_size is null then
      raise exception 'upload_missing' using errcode = 'P0002';
    end if;
    if v_size <> v_rec.size_bytes then
      raise exception 'size_mismatch' using errcode = '22023';
    end if;

    update public.recordings set status = 'uploaded', uploaded_at = now() where id = v_rec.id;
    update public.meetings set status = 'queued' where id = v_rec.meeting_id;

    v_period := private.current_period_start(v_rec.organization_id);
    insert into public.usage_metrics (organization_id, period_start, storage_bytes)
    values (v_rec.organization_id, v_period, v_size)
    on conflict (organization_id, period_start)
    do update set storage_bytes = public.usage_metrics.storage_bytes + excluded.storage_bytes;

    insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
    values (v_rec.organization_id, v_uid, 'upload.completed', 'recording', v_rec.id, jsonb_build_object('size', v_size));
  end if;

  insert into public.processing_jobs (organization_id, meeting_id, recording_id, created_by, kind, idempotency_key, payload)
  values (v_rec.organization_id, v_rec.meeting_id, v_rec.id, v_uid, 'extract_audio', 'extract_audio:' || v_rec.id,
          jsonb_build_object('recording_id', v_rec.id))
  on conflict (idempotency_key) do nothing;

  select id into v_job from public.processing_jobs where idempotency_key = 'extract_audio:' || v_rec.id;
  return jsonb_build_object('job_id', v_job, 'meeting_id', v_rec.meeting_id);
end;
$$;
revoke all on function public.complete_upload from public, anon;
grant execute on function public.complete_upload to authenticated;

-- -----------------------------------------------------------------------------
-- 3) Reprocessar manualmente uma etapa que falhou (spec 6.3)
-- -----------------------------------------------------------------------------
create or replace function public.retry_processing_job(p_job_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.processing_jobs;
begin
  select j.* into v_job from public.processing_jobs j
  join public.meetings m on m.id = j.meeting_id
  where j.id = p_job_id and m.owner_id = (select auth.uid());
  if v_job.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_job.status not in ('failed', 'canceled') then
    return v_job.id;
  end if;
  update public.processing_jobs
  set status = 'queued', attempts = 0, run_after = now(), last_error = null, started_at = null, finished_at = null
  where id = v_job.id;
  update public.meetings set status = 'queued' where id = v_job.meeting_id;
  update public.recordings set status = 'uploaded' where id = v_job.recording_id and status = 'failed';
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id)
  values (v_job.organization_id, (select auth.uid()), 'job.retried', 'processing_job', v_job.id);
  return v_job.id;
end;
$$;
revoke all on function public.retry_processing_job from public, anon;
grant execute on function public.retry_processing_job to authenticated;

-- -----------------------------------------------------------------------------
-- 4) Funções do worker (somente service_role)
-- -----------------------------------------------------------------------------

-- Pega o próximo job pronto (ou um job específico) com bloqueio seguro.
-- Jobs presos em "running" há mais de 30 minutos voltam para a fila.
create or replace function public.claim_processing_job(p_kinds public.job_kind[], p_job_id uuid default null)
returns setof public.processing_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Jobs presos (worker caiu): voltam para a fila, ou falham se já esgotaram as tentativas
  update public.processing_jobs
  set status = case when attempts >= max_attempts then 'failed'::public.job_status else 'queued'::public.job_status end,
      run_after = now(),
      finished_at = case when attempts >= max_attempts then now() else null end,
      last_error = case when attempts >= max_attempts
                        then 'O processamento demorou demais e foi interrompido. Toque em "Tentar de novo".'
                        else 'Tempo esgotado; tentando de novo.' end
  where status = 'running' and started_at < now() - interval '30 minutes';

  return query
  update public.processing_jobs j
  set status = 'running', attempts = j.attempts + 1, started_at = now(), finished_at = null
  where j.id = (
    select q.id from public.processing_jobs q
    where q.status = 'queued' and q.run_after <= now() and q.kind = any (p_kinds)
      and (p_job_id is null or q.id = p_job_id)
    order by q.run_after
    for update skip locked
    limit 1
  )
  returning j.*;
end;
$$;

create or replace function public.finish_processing_job(p_job_id uuid, p_result jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.processing_jobs;
  v_plan public.plans;
  v_used bigint;
  v_next_status public.job_status := 'queued';
begin
  update public.processing_jobs
  set status = 'succeeded', finished_at = now(), result = coalesce(p_result, '{}'::jsonb), last_error = null
  where id = p_job_id and status = 'running'
  returning * into v_job;
  if v_job.id is null then
    return;
  end if;

  if v_job.kind = 'extract_audio' then
    update public.recordings set status = 'ready' where id = v_job.recording_id;

    -- Próxima etapa: transcrição. Sem cota, fica "Aguardando cota" (spec 30.5).
    v_plan := private.org_plan(v_job.organization_id);
    select coalesce(transcription_seconds, 0) into v_used from public.usage_metrics
    where organization_id = v_job.organization_id and period_start = private.current_period_start(v_job.organization_id);
    if v_plan.monthly_minutes > 0 and coalesce(v_used, 0) >= v_plan.monthly_minutes * 60 then
      v_next_status := 'awaiting_quota';
    end if;

    insert into public.processing_jobs (organization_id, meeting_id, recording_id, created_by, kind, status, idempotency_key, payload)
    values (v_job.organization_id, v_job.meeting_id, v_job.recording_id, v_job.created_by, 'transcribe', v_next_status,
            'transcribe:' || v_job.recording_id, jsonb_build_object('recording_id', v_job.recording_id))
    on conflict (idempotency_key) do nothing;

    update public.meetings
    set status = case when v_next_status = 'awaiting_quota' then 'awaiting_quota'::public.meeting_status else 'queued'::public.meeting_status end
    where id = v_job.meeting_id;
  end if;
end;
$$;

create or replace function public.fail_processing_job(
  p_job_id uuid,
  p_error_code text,
  p_message text default null,
  p_retryable boolean default true
)
returns public.job_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.processing_jobs;
  v_final boolean;
begin
  select * into v_job from public.processing_jobs where id = p_job_id for update;
  if v_job.id is null then
    return null;
  end if;

  insert into public.processing_errors (job_id, organization_id, attempt, error_code, message)
  values (v_job.id, v_job.organization_id, v_job.attempts, left(p_error_code, 100), left(p_message, 2000));

  v_final := not coalesce(p_retryable, true) or v_job.attempts >= v_job.max_attempts;

  if v_final then
    update public.processing_jobs
    set status = 'failed', finished_at = now(), last_error = left(p_message, 500)
    where id = v_job.id;
    update public.meetings set status = 'failed' where id = v_job.meeting_id;
    if v_job.kind = 'extract_audio' then
      update public.recordings set status = 'failed' where id = v_job.recording_id;
    end if;
    return 'failed';
  end if;

  -- Espera crescente: 30 s, 60 s, 120 s...
  update public.processing_jobs
  set status = 'queued', last_error = left(p_message, 500),
      run_after = now() + make_interval(secs => 30 * power(2, greatest(v_job.attempts - 1, 0)))
  where id = v_job.id;
  return 'queued';
end;
$$;

revoke all on function public.claim_processing_job, public.finish_processing_job, public.fail_processing_job from public, anon, authenticated;
grant execute on function public.claim_processing_job, public.finish_processing_job, public.fail_processing_job to service_role;

-- Marca a conversa como "processando" quando um job começa
create or replace function private.on_job_running()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'running' and old.status is distinct from 'running' then
    update public.meetings set status = 'processing' where id = new.meeting_id and status <> 'processing';
    if new.kind = 'extract_audio' then
      update public.recordings set status = 'processing' where id = new.recording_id and status in ('uploaded', 'processing');
    end if;
  end if;
  return new;
end;
$$;
create trigger processing_jobs_running after update of status on public.processing_jobs
  for each row execute function private.on_job_running();

-- -----------------------------------------------------------------------------
-- Storage privado (spec 22.2): bucket "recordings"
-- Caminho: {organização}/{usuário}/{gravação}/original.ext | audio.m4a
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recordings', 'recordings', false, 1073741824, array['audio/*', 'video/*'])
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Só pode enviar para o caminho de uma gravação sua que ainda está em envio
create or replace function private.can_upload_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.recordings r
    where r.storage_path = p_name and r.owner_id = (select auth.uid()) and r.status = 'uploading'
  );
$$;

create or replace function private.can_read_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.recordings r
    where (r.storage_path = p_name or r.audio_path = p_name)
      and r.deleted_at is null
      and (
        r.owner_id = (select auth.uid())
        or private.has_org_role(r.organization_id, array['admin', 'manager']::public.org_role[])
      )
  );
$$;
grant execute on function private.can_upload_object(text), private.can_read_object(text) to authenticated;

create policy "recordings_objects_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'recordings' and private.can_upload_object(name));
create policy "recordings_objects_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'recordings' and private.can_upload_object(name))
  with check (bucket_id = 'recordings' and private.can_upload_object(name));
create policy "recordings_objects_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'recordings' and (private.can_read_object(name) or private.can_upload_object(name)));

-- Registra as migrations para o CLI não reaplicar depois
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
insert into supabase_migrations.schema_migrations (version, name) values ('20261212000001', 'core_identity') on conflict do nothing;
insert into supabase_migrations.schema_migrations (version, name) values ('20261212000002', 'meetings_tasks_base') on conflict do nothing;
insert into supabase_migrations.schema_migrations (version, name) values ('20261212000003', 'capture_import') on conflict do nothing;
commit;
