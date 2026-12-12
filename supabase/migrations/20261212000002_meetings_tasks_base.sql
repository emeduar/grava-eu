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
