-- =============================================================================
-- Grava Eu — Etapa 3: transcrição, participantes, IA, atas, plano de ação e
-- compartilhamento (spec 7, 8, 9, 11, 12, 13, 22 e critérios 28.4/28.5).
--
-- Regras:
-- * Transcrição e análise da IA são gravadas só pelo worker (service_role),
--   via save_transcript / save_analysis, de forma atômica.
-- * Correções de participantes passam por funções que guardam histórico
--   (valor anterior e novo) e permitem desfazer.
-- * Toda ata da IA começa como rascunho. Documentos aprovados e tarefas
--   confirmadas não são alterados automaticamente: ficam "para revisar".
-- * Compartilhamento: por e-mail (leitor ou editor) e por link só de leitura,
--   com validade, lido por get_shared_meeting (sem login).
-- =============================================================================

alter type public.task_status add value if not exists 'awaiting_confirmation' before 'todo';
alter type public.task_status add value if not exists 'blocked' after 'waiting';

create type public.minutes_status as enum ('draft', 'approved');
create type public.share_permission as enum ('viewer', 'editor');

-- -----------------------------------------------------------------------------
-- Participantes (contatos da organização) — spec 9
-- -----------------------------------------------------------------------------
create table public.participants (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  company text check (company is null or char_length(company) <= 120),
  role_title text check (role_title is null or char_length(role_title) <= 120),
  email text check (email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+$')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index participants_org_name_idx on public.participants (organization_id, lower(name));
create trigger participants_updated_at before update on public.participants
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Transcrições, vozes e trechos — spec 7 e 8
-- -----------------------------------------------------------------------------
create table public.transcripts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  recording_id uuid references public.recordings (id) on delete set null,
  version integer not null default 1 check (version > 0),
  is_current boolean not null default true,
  provider text not null,
  model text not null,
  language text,
  duration_seconds numeric(10, 2),
  confidence numeric(4, 3),
  is_test boolean not null default false,
  request_id text,
  created_at timestamptz not null default now(),
  unique (meeting_id, version)
);
create unique index transcripts_current_key on public.transcripts (meeting_id) where is_current;

-- Cada voz separada pelo provedor (diarização). A identidade real fica em participant_id.
create table public.meeting_speakers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  transcript_id uuid references public.transcripts (id) on delete cascade,
  provider_label text,
  label text not null check (char_length(label) between 1 and 60),
  color_index integer not null default 0 check (color_index >= 0),
  participant_id uuid references public.participants (id) on delete set null,
  merged_into uuid references public.meeting_speakers (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index meeting_speakers_meeting_idx on public.meeting_speakers (meeting_id);
create trigger meeting_speakers_updated_at before update on public.meeting_speakers
  for each row execute function private.set_updated_at();

create table public.transcript_segments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  transcript_id uuid not null references public.transcripts (id) on delete cascade,
  start_seconds numeric(10, 2) not null check (start_seconds >= 0),
  end_seconds numeric(10, 2) not null,
  speaker_id uuid references public.meeting_speakers (id) on delete set null,
  original_speaker_id uuid references public.meeting_speakers (id) on delete set null,
  text text not null,
  confidence numeric(4, 3),
  flags text[] not null default '{}',
  edited_at timestamptz,
  edited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (end_seconds >= start_seconds)
);
create index transcript_segments_order_idx on public.transcript_segments (transcript_id, start_seconds, created_at);
create index transcript_segments_speaker_idx on public.transcript_segments (speaker_id);
create index transcript_segments_search_idx on public.transcript_segments
  using gin (to_tsvector('portuguese', text));

-- Histórico de correções de participantes (spec 9): quem, quando, antes e depois
create table public.speaker_changes (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  action text not null,
  description text not null,
  old_value text,
  new_value text,
  undo jsonb not null default '{}'::jsonb,
  undone_at timestamptz,
  undone_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index speaker_changes_meeting_idx on public.speaker_changes (meeting_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Resultados da IA (spec 11) e atas com versões (spec 12)
-- -----------------------------------------------------------------------------
create table public.summaries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  transcript_id uuid references public.transcripts (id) on delete set null,
  version integer not null check (version > 0),
  provider text not null,
  model text not null,
  is_test boolean not null default false,
  template text not null default 'formal',
  content jsonb not null,
  warnings jsonb not null default '[]'::jsonb,
  usage jsonb,
  needs_review boolean not null default false,
  created_at timestamptz not null default now(),
  unique (meeting_id, version)
);

create table public.meeting_minutes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  meeting_id uuid not null unique references public.meetings (id) on delete cascade,
  number text not null,
  template text not null default 'formal',
  status public.minutes_status not null default 'draft',
  current_version integer not null default 1,
  approved_version integer,
  approved_at timestamptz,
  approved_by uuid references auth.users (id) on delete set null,
  needs_review boolean not null default false,
  header_text text check (header_text is null or char_length(header_text) <= 200),
  footer_text text check (footer_text is null or char_length(footer_text) <= 200),
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index meeting_minutes_number_key on public.meeting_minutes (organization_id, number);
create trigger meeting_minutes_updated_at before update on public.meeting_minutes
  for each row execute function private.set_updated_at();

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  minutes_id uuid not null references public.meeting_minutes (id) on delete cascade,
  version integer not null check (version > 0),
  content_md text not null check (char_length(content_md) <= 200000),
  source text not null check (source in ('ai', 'user', 'speaker_update', 'restore')),
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (minutes_id, version)
);

-- -----------------------------------------------------------------------------
-- Plano de ação (spec 13): evidência, origem, histórico
-- -----------------------------------------------------------------------------
alter table public.action_items
  add column summary_id uuid references public.summaries (id) on delete set null,
  add column source_speaker_id uuid references public.meeting_speakers (id) on delete set null,
  add column evidence jsonb not null default '[]'::jsonb,
  add column due_text text check (due_text is null or char_length(due_text) <= 200),
  add column start_at timestamptz,
  add column notes text check (notes is null or char_length(notes) <= 4000),
  add column ai_generated boolean not null default false,
  add column confirmed_at timestamptz;

create table public.task_history (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  action_item_id uuid not null references public.action_items (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  field text not null,
  old_value text,
  new_value text,
  created_at timestamptz not null default now()
);
create index task_history_item_idx on public.task_history (action_item_id, created_at desc);

create or replace function private.log_task_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  f text;
  o text;
  n text;
begin
  foreach f in array array['title', 'description', 'assignee_name', 'status', 'priority', 'due_at', 'start_at', 'notes'] loop
    execute format('select ($1).%I::text, ($2).%I::text', f, f) into o, n using old, new;
    if o is distinct from n then
      insert into public.task_history (organization_id, action_item_id, user_id, field, old_value, new_value)
      values (new.organization_id, new.id, (select auth.uid()), f, o, n);
    end if;
  end loop;
  if new.status = 'done' and old.status <> 'done' then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;
create trigger action_items_history before update on public.action_items
  for each row execute function private.log_task_changes();

-- -----------------------------------------------------------------------------
-- Compartilhamento (spec 12.2 "compartilhar com controle de acesso")
-- -----------------------------------------------------------------------------
create table public.meeting_shares (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+$'),
  permission public.share_permission not null default 'viewer',
  created_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index meeting_shares_active_key on public.meeting_shares (meeting_id, email) where revoked_at is null;
create index meeting_shares_email_idx on public.meeting_shares (email) where revoked_at is null;
create trigger meeting_shares_updated_at before update on public.meeting_shares
  for each row execute function private.set_updated_at();

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  token text not null unique check (char_length(token) >= 32),
  include_transcript boolean not null default false,
  expires_at timestamptz not null,
  created_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  access_count integer not null default 0,
  last_accessed_at timestamptz,
  created_at timestamptz not null default now()
);
create index share_links_meeting_idx on public.share_links (meeting_id);

-- -----------------------------------------------------------------------------
-- Permissões
-- -----------------------------------------------------------------------------

-- Permissão vinda de compartilhamento por e-mail (null = não compartilhado)
create or replace function private.meeting_share_permission(p_meeting uuid)
returns public.share_permission
language sql
stable
security definer
set search_path = ''
as $$
  select case when bool_or(s.permission = 'editor') then 'editor'::public.share_permission
              when count(*) > 0 then 'viewer'::public.share_permission end
  from public.meeting_shares s
  where s.meeting_id = p_meeting and s.revoked_at is null
    and s.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    and coalesce((select auth.jwt()) ->> 'email', '') <> '';
$$;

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
      and m.deleted_at is null
      and (
        m.owner_id = (select auth.uid())
        or private.has_org_role(m.organization_id, array['admin', 'manager']::public.org_role[])
      )
  ) or private.meeting_share_permission(p_meeting) is not null;
$$;

-- Pode corrigir participantes, editar ata e tarefas: dono ou editor convidado
create or replace function private.can_edit_meeting(p_meeting uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.meetings m
    where m.id = p_meeting and m.deleted_at is null and m.owner_id = (select auth.uid())
  ) or coalesce(private.meeting_share_permission(p_meeting) = 'editor', false);
$$;
grant execute on function private.meeting_share_permission(uuid), private.can_read_meeting(uuid),
  private.can_edit_meeting(uuid) to authenticated;

-- Conversas e arquivos também ficam visíveis para quem recebeu o compartilhamento
drop policy "meetings_select" on public.meetings;
create policy "meetings_select" on public.meetings
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or private.has_org_role(organization_id, array['admin', 'manager']::public.org_role[])
    or private.meeting_share_permission(id) is not null
  );

drop policy "recordings_select" on public.recordings;
create policy "recordings_select" on public.recordings
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or private.has_org_role(organization_id, array['admin', 'manager']::public.org_role[])
    or private.meeting_share_permission(meeting_id) is not null
  );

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
        or private.meeting_share_permission(r.meeting_id) is not null
      )
  );
$$;

drop policy "tasks_select" on public.action_items;
create policy "tasks_select" on public.action_items
  for select to authenticated
  using (
    created_by = (select auth.uid())
    or assignee_id = (select auth.uid())
    or private.has_org_role(organization_id, array['admin', 'manager']::public.org_role[])
    or (meeting_id is not null and private.can_read_meeting(meeting_id))
  );

alter table public.participants enable row level security;
alter table public.transcripts enable row level security;
alter table public.meeting_speakers enable row level security;
alter table public.transcript_segments enable row level security;
alter table public.speaker_changes enable row level security;
alter table public.summaries enable row level security;
alter table public.meeting_minutes enable row level security;
alter table public.document_versions enable row level security;
alter table public.task_history enable row level security;
alter table public.meeting_shares enable row level security;
alter table public.share_links enable row level security;

create policy "participants_select" on public.participants
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or private.has_org_role(organization_id, array['admin', 'manager']::public.org_role[])
    or exists (
      select 1 from public.meeting_speakers s
      where s.participant_id = participants.id and private.can_read_meeting(s.meeting_id)
    )
  );
create policy "participants_update_own" on public.participants
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "transcripts_select" on public.transcripts
  for select to authenticated using (private.can_read_meeting(meeting_id));
create policy "speakers_select" on public.meeting_speakers
  for select to authenticated using (private.can_read_meeting(meeting_id));
create policy "segments_select" on public.transcript_segments
  for select to authenticated using (private.can_read_meeting(meeting_id));
create policy "speaker_changes_select" on public.speaker_changes
  for select to authenticated using (private.can_read_meeting(meeting_id));
create policy "summaries_select" on public.summaries
  for select to authenticated using (private.can_read_meeting(meeting_id));
create policy "minutes_select" on public.meeting_minutes
  for select to authenticated using (private.can_read_meeting(meeting_id));
create policy "document_versions_select" on public.document_versions
  for select to authenticated using (private.can_read_meeting(meeting_id));
create policy "task_history_select" on public.task_history
  for select to authenticated
  using (exists (select 1 from public.action_items a where a.id = action_item_id));
create policy "shares_select" on public.meeting_shares
  for select to authenticated
  using (
    exists (select 1 from public.meetings m where m.id = meeting_id and m.owner_id = (select auth.uid()))
    or email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  );
create policy "share_links_select_owner" on public.share_links
  for select to authenticated
  using (exists (select 1 from public.meetings m where m.id = meeting_id and m.owner_id = (select auth.uid())));

revoke all on public.participants, public.transcripts, public.meeting_speakers, public.transcript_segments,
  public.speaker_changes, public.summaries, public.meeting_minutes, public.document_versions,
  public.task_history, public.meeting_shares, public.share_links from anon;
revoke insert, update, delete on public.transcripts, public.meeting_speakers, public.transcript_segments,
  public.speaker_changes, public.summaries, public.meeting_minutes, public.document_versions,
  public.task_history, public.meeting_shares, public.share_links from authenticated;
revoke insert, delete on public.participants from authenticated;
-- Tarefas: dono e responsável continuam pelas políticas da etapa 1; editores
-- convidados usam update_action_item / create_action_item (com verificação).

-- -----------------------------------------------------------------------------
-- Funções auxiliares
-- -----------------------------------------------------------------------------
create or replace function private.regex_escape(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(p, '([.\\+*?\[^\]$(){}=!<>|:\-#/])', '\\\1', 'g');
$$;

create or replace function private.speaker_name(p_speaker uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p.name, s.label)
  from public.meeting_speakers s left join public.participants p on p.id = s.participant_id
  where s.id = p_speaker;
$$;

-- Depois de corrigir um participante (spec 9 "após a confirmação, atualizar"):
-- * rascunho da ata: troca o nome antigo pelo novo e cria uma versão;
-- * tarefas ainda não confirmadas: troca o responsável;
-- * ata aprovada, resumo e tarefas confirmadas: ficam marcados "para revisar".
create or replace function private.propagate_rename(p_meeting uuid, p_old text, p_new text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_min public.meeting_minutes;
  v_content text;
  v_new_content text;
  v_pattern text;
begin
  update public.summaries set needs_review = true
  where meeting_id = p_meeting and version = (select max(version) from public.summaries where meeting_id = p_meeting);

  if p_old is null or p_new is null or p_old = p_new then
    update public.meeting_minutes set needs_review = true where meeting_id = p_meeting and status = 'approved';
    return;
  end if;

  v_pattern := '\m' || private.regex_escape(p_old) || '\M';

  update public.action_items
  set assignee_name = regexp_replace(assignee_name, v_pattern, p_new, 'g')
  where meeting_id = p_meeting and status = 'awaiting_confirmation' and assignee_name ~ v_pattern;

  select * into v_min from public.meeting_minutes where meeting_id = p_meeting;
  if v_min.id is null then
    return;
  end if;
  if v_min.status = 'approved' then
    update public.meeting_minutes set needs_review = true where id = v_min.id;
    return;
  end if;
  select content_md into v_content from public.document_versions
  where minutes_id = v_min.id and version = v_min.current_version;
  v_new_content := regexp_replace(v_content, v_pattern, p_new, 'g');
  if v_new_content is distinct from v_content then
    insert into public.document_versions (organization_id, meeting_id, minutes_id, version, content_md, source, note, created_by)
    values (v_min.organization_id, p_meeting, v_min.id, v_min.current_version + 1, v_new_content, 'speaker_update',
            left('Participante atualizado: ' || p_old || ' → ' || p_new, 300), (select auth.uid()));
    update public.meeting_minutes set current_version = current_version + 1 where id = v_min.id;
  end if;
end;
$$;

-- Próximo número de ata da organização no ano: "001/2026"
create or replace function private.next_minutes_number(p_org uuid, p_year integer)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lpad((coalesce(max(split_part(number, '/', 1)::integer), 0) + 1)::text, 3, '0') || '/' || p_year
  from public.meeting_minutes
  where organization_id = p_org and split_part(number, '/', 2) = p_year::text and split_part(number, '/', 1) ~ '^\d+$';
$$;

-- -----------------------------------------------------------------------------
-- Worker: gravar transcrição (atômico)
-- p_payload: {provider, model, language, duration_seconds, confidence, is_test,
--             request_id, segments: [{start, end, speaker, text, confidence, flags}]}
-- -----------------------------------------------------------------------------
create or replace function public.save_transcript(p_job_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.processing_jobs;
  v_tr uuid;
  v_version integer;
  v_seg jsonb;
  v_label text;
  v_speaker uuid;
  v_map jsonb := '{}'::jsonb;
  v_n integer := 0;
  v_count integer := 0;
begin
  select * into v_job from public.processing_jobs where id = p_job_id and kind = 'transcribe';
  if v_job.id is null then
    raise exception 'job_not_found' using errcode = 'P0002';
  end if;

  select coalesce(max(version), 0) + 1 into v_version from public.transcripts where meeting_id = v_job.meeting_id;
  update public.transcripts set is_current = false where meeting_id = v_job.meeting_id and is_current;

  insert into public.transcripts (organization_id, meeting_id, recording_id, version, provider, model, language,
                                  duration_seconds, confidence, is_test, request_id)
  values (v_job.organization_id, v_job.meeting_id, v_job.recording_id, v_version,
          left(coalesce(p_payload ->> 'provider', 'desconhecido'), 40), left(coalesce(p_payload ->> 'model', ''), 80),
          left(p_payload ->> 'language', 20), (p_payload ->> 'duration_seconds')::numeric,
          (p_payload ->> 'confidence')::numeric, coalesce((p_payload ->> 'is_test')::boolean, false),
          left(p_payload ->> 'request_id', 200))
  returning id into v_tr;

  for v_seg in select * from jsonb_array_elements(coalesce(p_payload -> 'segments', '[]'::jsonb)) loop
    v_label := coalesce(v_seg ->> 'speaker', '?');
    if v_map ? v_label then
      v_speaker := (v_map ->> v_label)::uuid;
    else
      v_n := v_n + 1;
      insert into public.meeting_speakers (organization_id, meeting_id, transcript_id, provider_label, label, color_index)
      values (v_job.organization_id, v_job.meeting_id, v_tr, v_label, 'Participante ' || v_n, v_n - 1)
      returning id into v_speaker;
      v_map := v_map || jsonb_build_object(v_label, v_speaker);
    end if;
    insert into public.transcript_segments (organization_id, meeting_id, transcript_id, start_seconds, end_seconds,
                                            speaker_id, original_speaker_id, text, confidence, flags)
    values (v_job.organization_id, v_job.meeting_id, v_tr, greatest((v_seg ->> 'start')::numeric, 0),
            greatest((v_seg ->> 'end')::numeric, (v_seg ->> 'start')::numeric, 0), v_speaker, v_speaker,
            left(coalesce(v_seg ->> 'text', ''), 20000), (v_seg ->> 'confidence')::numeric,
            coalesce(array(select jsonb_array_elements_text(v_seg -> 'flags')), '{}'));
    v_count := v_count + 1;
  end loop;

  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  values (v_job.organization_id, null, 'transcript.created', 'transcript', v_tr,
          jsonb_build_object('provider', p_payload ->> 'provider', 'segments', v_count, 'speakers', v_n));

  return jsonb_build_object('transcript_id', v_tr, 'version', v_version, 'segments', v_count, 'speakers', v_n);
end;
$$;

-- -----------------------------------------------------------------------------
-- Worker: gravar análise da IA, ata (rascunho) e tarefas (aguardando confirmação)
-- p_payload: {provider, model, is_test, template, content, warnings, usage,
--             minutes_md (com {{NUMERO}}), tasks: [{title, description,
--             assignee_name, source_speaker_id, due_text, due_date, priority, evidence}]}
-- -----------------------------------------------------------------------------
create or replace function public.save_analysis(p_job_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.processing_jobs;
  v_tr uuid;
  v_summary uuid;
  v_version integer;
  v_min public.meeting_minutes;
  v_number text;
  v_year integer;
  v_task jsonb;
  v_tasks integer := 0;
  v_started timestamptz;
  v_owner uuid;
begin
  select * into v_job from public.processing_jobs where id = p_job_id and kind = 'summarize';
  if v_job.id is null then
    raise exception 'job_not_found' using errcode = 'P0002';
  end if;
  select coalesce(started_at, created_at), owner_id into v_started, v_owner from public.meetings where id = v_job.meeting_id;
  select id into v_tr from public.transcripts where meeting_id = v_job.meeting_id and is_current;

  select coalesce(max(version), 0) + 1 into v_version from public.summaries where meeting_id = v_job.meeting_id;
  insert into public.summaries (organization_id, meeting_id, transcript_id, version, provider, model, is_test, template,
                                content, warnings, usage)
  values (v_job.organization_id, v_job.meeting_id, v_tr, v_version, left(p_payload ->> 'provider', 40),
          left(p_payload ->> 'model', 80), coalesce((p_payload ->> 'is_test')::boolean, false),
          coalesce(p_payload ->> 'template', 'formal'), p_payload -> 'content',
          coalesce(p_payload -> 'warnings', '[]'::jsonb), p_payload -> 'usage')
  returning id into v_summary;

  -- Ata: sempre um novo rascunho; a versão aprovada continua guardada
  select * into v_min from public.meeting_minutes where meeting_id = v_job.meeting_id;
  if v_min.id is null then
    v_year := extract(year from (v_started at time zone 'America/Sao_Paulo'))::integer;
    v_number := private.next_minutes_number(v_job.organization_id, v_year);
    insert into public.meeting_minutes (organization_id, meeting_id, number, template, is_test)
    values (v_job.organization_id, v_job.meeting_id, v_number, coalesce(p_payload ->> 'template', 'formal'),
            coalesce((p_payload ->> 'is_test')::boolean, false))
    returning * into v_min;
    insert into public.document_versions (organization_id, meeting_id, minutes_id, version, content_md, source, note)
    values (v_job.organization_id, v_job.meeting_id, v_min.id, 1,
            replace(p_payload ->> 'minutes_md', '{{NUMERO}}', v_number), 'ai', 'Gerada pela IA');
  else
    insert into public.document_versions (organization_id, meeting_id, minutes_id, version, content_md, source, note)
    values (v_job.organization_id, v_job.meeting_id, v_min.id, v_min.current_version + 1,
            replace(p_payload ->> 'minutes_md', '{{NUMERO}}', v_min.number), 'ai', 'Gerada de novo pela IA');
    update public.meeting_minutes
    set current_version = current_version + 1, status = 'draft', needs_review = false,
        template = coalesce(p_payload ->> 'template', template),
        is_test = coalesce((p_payload ->> 'is_test')::boolean, false)
    where id = v_min.id;
  end if;

  -- Tarefas sugeridas: substitui só as que ninguém confirmou ainda
  delete from public.action_items
  where meeting_id = v_job.meeting_id and ai_generated and status = 'awaiting_confirmation';

  for v_task in select * from jsonb_array_elements(coalesce(p_payload -> 'tasks', '[]'::jsonb)) loop
    insert into public.action_items (organization_id, meeting_id, created_by, assignee_name, title, description,
                                     status, priority, due_at, due_text, summary_id, source_speaker_id, evidence, ai_generated)
    values (v_job.organization_id, v_job.meeting_id, v_owner, left(v_task ->> 'assignee_name', 120),
            left(coalesce(nullif(v_task ->> 'title', ''), 'Tarefa'), 300), left(v_task ->> 'description', 4000),
            'awaiting_confirmation', coalesce((v_task ->> 'priority')::public.task_priority, 'medium'),
            case when v_task ->> 'due_date' ~ '^\d{4}-\d{2}-\d{2}$'
                 then ((v_task ->> 'due_date') || ' 18:00')::timestamp at time zone 'America/Sao_Paulo' end,
            left(v_task ->> 'due_text', 200), v_summary,
            (select s.id from public.meeting_speakers s
             where s.id::text = v_task ->> 'source_speaker_id' and s.meeting_id = v_job.meeting_id),
            coalesce(v_task -> 'evidence', '[]'::jsonb), true);
    v_tasks := v_tasks + 1;
  end loop;

  update public.meetings
  set title = case when title in ('Gravação', 'Nova conversa') or title = (select r.original_filename from public.recordings r where r.id = v_job.recording_id)
                   then left(coalesce(nullif(p_payload -> 'content' ->> 'titulo', ''), title), 200) else title end
  where id = v_job.meeting_id;

  return jsonb_build_object('summary_id', v_summary, 'minutes_id', v_min.id, 'tasks', v_tasks);
end;
$$;

revoke all on function public.save_transcript, public.save_analysis from public, anon, authenticated;
grant execute on function public.save_transcript, public.save_analysis to service_role;

-- -----------------------------------------------------------------------------
-- Fila: depois da transcrição vem a IA; consumo de minutos (spec 30.5)
-- -----------------------------------------------------------------------------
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
  v_seconds integer;
  v_opts jsonb;
begin
  update public.processing_jobs
  set status = 'succeeded', finished_at = now(), result = coalesce(p_result, '{}'::jsonb), last_error = null
  where id = p_job_id and status = 'running'
  returning * into v_job;
  if v_job.id is null then
    return;
  end if;

  select processing_options into v_opts from public.recordings where id = v_job.recording_id;
  v_opts := coalesce(v_opts, '{}'::jsonb);

  if v_job.kind = 'extract_audio' then
    update public.recordings set status = 'ready' where id = v_job.recording_id;

    if coalesce((v_opts ->> 'transcribe')::boolean, true) is false then
      update public.meetings set status = 'ready' where id = v_job.meeting_id;
      return;
    end if;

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

  elsif v_job.kind = 'transcribe' then
    v_seconds := ceil(coalesce((p_result ->> 'duration_seconds')::numeric,
                               (select duration_seconds from public.recordings where id = v_job.recording_id), 0));
    insert into public.usage_metrics (organization_id, period_start, transcription_seconds)
    values (v_job.organization_id, private.current_period_start(v_job.organization_id), v_seconds)
    on conflict (organization_id, period_start)
    do update set transcription_seconds = public.usage_metrics.transcription_seconds + excluded.transcription_seconds;

    if coalesce((v_opts ->> 'summary')::boolean, true) or coalesce((v_opts ->> 'minutes')::boolean, true)
       or coalesce((v_opts ->> 'action_plan')::boolean, true) then
      insert into public.processing_jobs (organization_id, meeting_id, recording_id, created_by, kind, idempotency_key, payload)
      values (v_job.organization_id, v_job.meeting_id, v_job.recording_id, v_job.created_by, 'summarize',
              'summarize:' || v_job.id, jsonb_build_object('template', coalesce(v_opts ->> 'template', 'formal')))
      on conflict (idempotency_key) do nothing;
      update public.meetings set status = 'queued' where id = v_job.meeting_id;
    else
      update public.meetings set status = 'ready' where id = v_job.meeting_id;
    end if;

  elsif v_job.kind = 'summarize' then
    update public.meetings set status = 'ready' where id = v_job.meeting_id;
  end if;
end;
$$;
revoke all on function public.finish_processing_job from public, anon, authenticated;
grant execute on function public.finish_processing_job to service_role;

-- Gerar de novo (outro modelo de ata ou depois de corrigir participantes)
create or replace function public.request_analysis(p_meeting uuid, p_template text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.meetings;
  v_job uuid;
begin
  if not private.can_edit_meeting(p_meeting) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_m from public.meetings where id = p_meeting;
  if not exists (select 1 from public.transcripts where meeting_id = p_meeting and is_current) then
    raise exception 'no_transcript' using errcode = '22023';
  end if;
  if p_template is not null and p_template not in ('formal', 'executiva', 'simplificada', 'administrativa', 'comercial',
       'diretoria', 'assembleia', 'condominio', 'projetos', 'personalizado') then
    raise exception 'invalid_template' using errcode = '22023';
  end if;
  select id into v_job from public.processing_jobs
  where meeting_id = p_meeting and kind = 'summarize' and status in ('queued', 'running');
  if v_job is not null then
    return v_job;
  end if;
  insert into public.processing_jobs (organization_id, meeting_id, recording_id, created_by, kind, idempotency_key, payload)
  values (v_m.organization_id, p_meeting,
          (select id from public.recordings where meeting_id = p_meeting and deleted_at is null order by created_at limit 1),
          (select auth.uid()), 'summarize', 'summarize:' || p_meeting || ':' || gen_random_uuid(),
          jsonb_build_object('template', coalesce(p_template,
            (select template from public.meeting_minutes where meeting_id = p_meeting), 'formal')))
  returning id into v_job;
  update public.meetings set status = 'queued' where id = p_meeting;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  values (v_m.organization_id, (select auth.uid()), 'analysis.requested', 'meeting', p_meeting,
          jsonb_build_object('template', p_template));
  return v_job;
end;
$$;

-- -----------------------------------------------------------------------------
-- "Quem está falando?" — identificação e correções (spec 9)
-- -----------------------------------------------------------------------------

-- Encontra ou cria o participante: existente (p_participant_id) ou novo (p_new)
create or replace function private.resolve_participant(p_org uuid, p_participant_id uuid, p_new jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := nullif(trim(coalesce(p_new ->> 'name', '')), '');
begin
  if p_participant_id is not null then
    select id into v_id from public.participants
    where id = p_participant_id and organization_id = p_org;
    if v_id is null then
      raise exception 'participant_not_found' using errcode = 'P0002';
    end if;
    -- Atualiza empresa/cargo/e-mail quando informados
    if p_new is not null then
      update public.participants
      set company = coalesce(nullif(trim(p_new ->> 'company'), ''), company),
          role_title = coalesce(nullif(trim(p_new ->> 'role_title'), ''), role_title),
          email = coalesce(lower(nullif(trim(p_new ->> 'email'), '')), email)
      where id = v_id;
    end if;
    return v_id;
  end if;
  if v_name is null then
    raise exception 'name_required' using errcode = '22023';
  end if;
  insert into public.participants (organization_id, owner_id, name, company, role_title, email)
  values (p_org, (select auth.uid()), left(v_name, 120), nullif(trim(p_new ->> 'company'), ''),
          nullif(trim(p_new ->> 'role_title'), ''), lower(nullif(trim(p_new ->> 'email'), '')))
  returning id into v_id;
  return v_id;
end;
$$;

-- Voz "extra" para uma pessoa nesta reunião (usada quando a correção é só de alguns trechos)
create or replace function private.speaker_for_participant(p_meeting uuid, p_participant uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_org uuid;
  v_n integer;
begin
  select id into v_id from public.meeting_speakers
  where meeting_id = p_meeting and participant_id = p_participant and merged_into is null
  order by created_at limit 1;
  if v_id is not null then
    return v_id;
  end if;
  select organization_id into v_org from public.meetings where id = p_meeting;
  select count(*) + 1 into v_n from public.meeting_speakers where meeting_id = p_meeting;
  insert into public.meeting_speakers (organization_id, meeting_id, transcript_id, label, color_index, participant_id)
  values (v_org, p_meeting, (select id from public.transcripts where meeting_id = p_meeting and is_current),
          'Participante ' || v_n, v_n - 1, p_participant)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function private.new_speaker(p_meeting uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_org uuid;
  v_n integer;
begin
  select organization_id into v_org from public.meetings where id = p_meeting;
  select count(*) + 1 into v_n from public.meeting_speakers where meeting_id = p_meeting;
  insert into public.meeting_speakers (organization_id, meeting_id, transcript_id, label, color_index)
  values (v_org, p_meeting, (select id from public.transcripts where meeting_id = p_meeting and is_current),
          'Participante ' || v_n, v_n - 1)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function private.log_speaker_change(
  p_meeting uuid, p_action text, p_description text, p_old text, p_new text, p_undo jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  insert into public.speaker_changes (organization_id, meeting_id, user_id, action, description, old_value, new_value, undo)
  values ((select organization_id from public.meetings where id = p_meeting), p_meeting, (select auth.uid()),
          p_action, left(p_description, 500), left(p_old, 300), left(p_new, 300), p_undo)
  returning id into v_id;
  return v_id;
end;
$$;

-- Identificar participante.
-- p_scope: 'voice' (todas as falas desta voz), 'segment' (só esta fala),
--          'from_here' (desta fala em diante, mesma voz)
create or replace function public.identify_speaker(
  p_meeting uuid,
  p_speaker uuid,
  p_scope text,
  p_segment uuid default null,
  p_participant uuid default null,
  p_new jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_sp public.meeting_speakers;
  v_part uuid;
  v_old text;
  v_new text;
  v_target uuid;
  v_start numeric;
  v_segs jsonb;
  v_change bigint;
  v_count integer;
begin
  if not private.can_edit_meeting(p_meeting) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select organization_id into v_org from public.meetings where id = p_meeting;
  select * into v_sp from public.meeting_speakers where id = p_speaker and meeting_id = p_meeting;
  if v_sp.id is null then
    raise exception 'speaker_not_found' using errcode = 'P0002';
  end if;
  if p_scope not in ('voice', 'segment', 'from_here') then
    raise exception 'invalid_scope' using errcode = '22023';
  end if;
  if p_scope <> 'voice' and p_segment is null then
    raise exception 'segment_required' using errcode = '22023';
  end if;

  v_part := private.resolve_participant(v_org, p_participant, p_new);
  select name into v_new from public.participants where id = v_part;
  v_old := private.speaker_name(p_speaker);

  if p_scope = 'voice' then
    update public.meeting_speakers set participant_id = v_part where id = p_speaker;
    v_change := private.log_speaker_change(p_meeting, 'identify_voice',
      'Todas as falas de "' || v_old || '" agora são de ' || v_new, v_old, v_new,
      jsonb_build_object('speakers', jsonb_build_array(jsonb_build_object('id', v_sp.id, 'participant_id', v_sp.participant_id))));
    perform private.propagate_rename(p_meeting, v_old, v_new);
    return jsonb_build_object('change_id', v_change, 'participant_id', v_part, 'segments', null);
  end if;

  v_target := private.speaker_for_participant(p_meeting, v_part);
  if p_scope = 'segment' then
    select jsonb_agg(jsonb_build_object('id', id, 'speaker_id', speaker_id)) into v_segs
    from public.transcript_segments where id = p_segment and meeting_id = p_meeting;
    update public.transcript_segments set speaker_id = v_target where id = p_segment and meeting_id = p_meeting;
  else
    select start_seconds into v_start from public.transcript_segments where id = p_segment and meeting_id = p_meeting;
    select jsonb_agg(jsonb_build_object('id', id, 'speaker_id', speaker_id)) into v_segs
    from public.transcript_segments
    where meeting_id = p_meeting and speaker_id = p_speaker and start_seconds >= v_start;
    update public.transcript_segments set speaker_id = v_target
    where meeting_id = p_meeting and speaker_id = p_speaker and start_seconds >= v_start;
  end if;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'segment_not_found' using errcode = 'P0002';
  end if;

  v_change := private.log_speaker_change(p_meeting, case when p_scope = 'segment' then 'identify_segment' else 'identify_from_here' end,
    case when p_scope = 'segment' then '1 fala de "' || v_old || '" agora é de ' || v_new
         else v_count || ' falas de "' || v_old || '" (deste momento em diante) agora são de ' || v_new end,
    v_old, v_new, jsonb_build_object('segments', coalesce(v_segs, '[]'::jsonb)));
  perform private.propagate_rename(p_meeting, null, null);
  return jsonb_build_object('change_id', v_change, 'participant_id', v_part, 'segments', v_count);
end;
$$;

-- Alterar o responsável por uma fala (ou separar: p_to_speaker null cria uma voz nova)
create or replace function public.reassign_segment(p_segment uuid, p_to_speaker uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seg public.transcript_segments;
  v_target uuid := p_to_speaker;
  v_old text;
  v_new text;
  v_change bigint;
begin
  select * into v_seg from public.transcript_segments where id = p_segment;
  if v_seg.id is null or not private.can_edit_meeting(v_seg.meeting_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_target is null then
    v_target := private.new_speaker(v_seg.meeting_id);
  elsif not exists (select 1 from public.meeting_speakers where id = v_target and meeting_id = v_seg.meeting_id) then
    raise exception 'speaker_not_found' using errcode = 'P0002';
  end if;
  v_old := private.speaker_name(v_seg.speaker_id);
  v_new := private.speaker_name(v_target);
  update public.transcript_segments set speaker_id = v_target where id = v_seg.id;
  v_change := private.log_speaker_change(v_seg.meeting_id, case when p_to_speaker is null then 'separate' else 'reassign' end,
    case when p_to_speaker is null then 'Fala separada de "' || v_old || '" como ' || v_new
         else 'Fala de "' || v_old || '" passou para ' || v_new end,
    v_old, v_new,
    jsonb_build_object('segments', jsonb_build_array(jsonb_build_object('id', v_seg.id, 'speaker_id', v_seg.speaker_id))));
  perform private.propagate_rename(v_seg.meeting_id, null, null);
  return jsonb_build_object('change_id', v_change, 'speaker_id', v_target);
end;
$$;

-- Unificar participantes duplicados: as falas de p_source passam para p_target
create or replace function public.merge_speakers(p_meeting uuid, p_source uuid, p_target uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_segs jsonb;
  v_old text;
  v_new text;
  v_change bigint;
begin
  if not private.can_edit_meeting(p_meeting) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_source = p_target or (select count(*) from public.meeting_speakers
      where id in (p_source, p_target) and meeting_id = p_meeting and merged_into is null) <> 2 then
    raise exception 'speaker_not_found' using errcode = 'P0002';
  end if;
  v_old := private.speaker_name(p_source);
  v_new := private.speaker_name(p_target);
  select jsonb_agg(jsonb_build_object('id', id, 'speaker_id', speaker_id)) into v_segs
  from public.transcript_segments where meeting_id = p_meeting and speaker_id = p_source;
  update public.transcript_segments set speaker_id = p_target where meeting_id = p_meeting and speaker_id = p_source;
  update public.meeting_speakers set merged_into = p_target where id = p_source;
  v_change := private.log_speaker_change(p_meeting, 'merge', '"' || v_old || '" foi unificado com ' || v_new, v_old, v_new,
    jsonb_build_object('segments', coalesce(v_segs, '[]'::jsonb),
                       'speakers', jsonb_build_array(jsonb_build_object('id', p_source, 'merged_into', null))));
  perform private.propagate_rename(p_meeting, v_old, v_new);
  return jsonb_build_object('change_id', v_change);
end;
$$;

-- Dividir uma fala entre duas pessoas: o texto a partir de p_char_index vai para p_second_speaker
create or replace function public.split_segment(p_segment uuid, p_char_index integer, p_second_speaker uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seg public.transcript_segments;
  v_first text;
  v_second text;
  v_cut numeric;
  v_target uuid := p_second_speaker;
  v_new uuid;
  v_change bigint;
begin
  select * into v_seg from public.transcript_segments where id = p_segment;
  if v_seg.id is null or not private.can_edit_meeting(v_seg.meeting_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_first := trim(left(v_seg.text, p_char_index));
  v_second := trim(substr(v_seg.text, p_char_index + 1));
  if p_char_index is null or v_first = '' or v_second = '' then
    raise exception 'invalid_split' using errcode = '22023';
  end if;
  if v_target is null then
    v_target := private.new_speaker(v_seg.meeting_id);
  elsif not exists (select 1 from public.meeting_speakers where id = v_target and meeting_id = v_seg.meeting_id) then
    raise exception 'speaker_not_found' using errcode = 'P0002';
  end if;
  -- Tempo dividido na proporção do texto
  v_cut := round(v_seg.start_seconds + (v_seg.end_seconds - v_seg.start_seconds)
                 * char_length(v_first)::numeric / greatest(char_length(v_seg.text), 1), 2);
  update public.transcript_segments
  set text = v_first, end_seconds = v_cut, edited_at = now(), edited_by = (select auth.uid())
  where id = v_seg.id;
  insert into public.transcript_segments (organization_id, meeting_id, transcript_id, start_seconds, end_seconds,
                                          speaker_id, original_speaker_id, text, confidence, flags, edited_at, edited_by)
  values (v_seg.organization_id, v_seg.meeting_id, v_seg.transcript_id, v_cut, v_seg.end_seconds, v_target,
          v_seg.original_speaker_id, v_second, v_seg.confidence, v_seg.flags, now(), (select auth.uid()))
  returning id into v_new;
  v_change := private.log_speaker_change(v_seg.meeting_id, 'split',
    'Fala dividida: a segunda parte passou para ' || private.speaker_name(v_target),
    private.speaker_name(v_seg.speaker_id), private.speaker_name(v_target),
    jsonb_build_object('split', jsonb_build_object('id', v_seg.id, 'text', v_seg.text, 'end_seconds', v_seg.end_seconds,
                                                   'new_segment_id', v_new)));
  perform private.propagate_rename(v_seg.meeting_id, null, null);
  return jsonb_build_object('change_id', v_change, 'new_segment_id', v_new);
end;
$$;

-- Desfazer a última alteração ainda ativa desta conversa
create or replace function public.undo_speaker_change(p_change bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ch public.speaker_changes;
  v_item jsonb;
  v_old text;
  v_new text;
begin
  select * into v_ch from public.speaker_changes where id = p_change;
  if v_ch.id is null or not private.can_edit_meeting(v_ch.meeting_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_ch.undone_at is not null then
    raise exception 'already_undone' using errcode = '22023';
  end if;
  if exists (select 1 from public.speaker_changes where meeting_id = v_ch.meeting_id and undone_at is null and id > v_ch.id) then
    raise exception 'not_latest' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(v_ch.undo -> 'segments', '[]'::jsonb)) loop
    update public.transcript_segments set speaker_id = (v_item ->> 'speaker_id')::uuid
    where id = (v_item ->> 'id')::uuid and meeting_id = v_ch.meeting_id;
  end loop;
  for v_item in select * from jsonb_array_elements(coalesce(v_ch.undo -> 'speakers', '[]'::jsonb)) loop
    if v_item ? 'participant_id' then
      update public.meeting_speakers set participant_id = (v_item ->> 'participant_id')::uuid
      where id = (v_item ->> 'id')::uuid and meeting_id = v_ch.meeting_id;
    end if;
    if v_item ? 'merged_into' then
      update public.meeting_speakers set merged_into = (v_item ->> 'merged_into')::uuid
      where id = (v_item ->> 'id')::uuid and meeting_id = v_ch.meeting_id;
    end if;
  end loop;
  if v_ch.undo ? 'split' then
    delete from public.transcript_segments
    where id = (v_ch.undo -> 'split' ->> 'new_segment_id')::uuid and meeting_id = v_ch.meeting_id;
    update public.transcript_segments
    set text = v_ch.undo -> 'split' ->> 'text', end_seconds = (v_ch.undo -> 'split' ->> 'end_seconds')::numeric
    where id = (v_ch.undo -> 'split' ->> 'id')::uuid and meeting_id = v_ch.meeting_id;
  end if;

  update public.speaker_changes set undone_at = now(), undone_by = (select auth.uid()) where id = v_ch.id;
  v_old := v_ch.new_value;
  v_new := v_ch.old_value;
  insert into public.speaker_changes (organization_id, meeting_id, user_id, action, description, old_value, new_value, undone_at)
  values (v_ch.organization_id, v_ch.meeting_id, (select auth.uid()), 'undo',
          left('Desfeito: ' || v_ch.description, 500), v_old, v_new, now());
  if v_ch.action in ('identify_voice', 'merge') then
    perform private.propagate_rename(v_ch.meeting_id, v_old, v_new);
  else
    perform private.propagate_rename(v_ch.meeting_id, null, null);
  end if;
  return jsonb_build_object('undone', v_ch.id);
end;
$$;

-- Corrigir o texto de uma fala (spec 7 "edição manual")
create or replace function public.edit_segment_text(p_segment uuid, p_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seg public.transcript_segments;
begin
  select * into v_seg from public.transcript_segments where id = p_segment;
  if v_seg.id is null or not private.can_edit_meeting(v_seg.meeting_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_text, ''))) = 0 or char_length(p_text) > 20000 then
    raise exception 'invalid_text' using errcode = '22023';
  end if;
  update public.transcript_segments
  set text = trim(p_text), edited_at = now(), edited_by = (select auth.uid()),
      flags = array_remove(flags, 'review')
  where id = v_seg.id;
  perform private.log_speaker_change(v_seg.meeting_id, 'edit_text', 'Texto de uma fala corrigido',
    left(v_seg.text, 300), left(trim(p_text), 300), '{}'::jsonb);
end;
$$;

-- -----------------------------------------------------------------------------
-- Ata: editar (nova versão), aprovar, restaurar, configurar (spec 12.2)
-- -----------------------------------------------------------------------------
create or replace function public.save_minutes_version(p_minutes uuid, p_content text, p_note text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_min public.meeting_minutes;
  v_current text;
begin
  select * into v_min from public.meeting_minutes where id = p_minutes;
  if v_min.id is null or not private.can_edit_meeting(v_min.meeting_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(coalesce(p_content, '')) = 0 or char_length(p_content) > 200000 then
    raise exception 'invalid_content' using errcode = '22023';
  end if;
  select content_md into v_current from public.document_versions where minutes_id = v_min.id and version = v_min.current_version;
  if v_current = p_content then
    return v_min.current_version;
  end if;
  insert into public.document_versions (organization_id, meeting_id, minutes_id, version, content_md, source, note, created_by)
  values (v_min.organization_id, v_min.meeting_id, v_min.id, v_min.current_version + 1, p_content, 'user',
          left(coalesce(nullif(trim(p_note), ''), 'Editada'), 300), (select auth.uid()));
  -- Editar uma ata aprovada cria um novo rascunho; a versão aprovada continua guardada
  update public.meeting_minutes set current_version = current_version + 1, status = 'draft' where id = v_min.id;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  values (v_min.organization_id, (select auth.uid()), 'minutes.edited', 'meeting_minutes', v_min.id,
          jsonb_build_object('version', v_min.current_version + 1));
  return v_min.current_version + 1;
end;
$$;

create or replace function public.approve_minutes(p_minutes uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_min public.meeting_minutes;
begin
  select * into v_min from public.meeting_minutes where id = p_minutes;
  if v_min.id is null or not private.can_edit_meeting(v_min.meeting_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.meeting_minutes
  set status = 'approved', approved_version = current_version, approved_at = now(),
      approved_by = (select auth.uid()), needs_review = false
  where id = v_min.id;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  values (v_min.organization_id, (select auth.uid()), 'minutes.approved', 'meeting_minutes', v_min.id,
          jsonb_build_object('version', v_min.current_version));
  return v_min.current_version;
end;
$$;

create or replace function public.restore_minutes_version(p_minutes uuid, p_version integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_min public.meeting_minutes;
  v_content text;
begin
  select * into v_min from public.meeting_minutes where id = p_minutes;
  if v_min.id is null or not private.can_edit_meeting(v_min.meeting_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select content_md into v_content from public.document_versions where minutes_id = v_min.id and version = p_version;
  if v_content is null then
    raise exception 'version_not_found' using errcode = 'P0002';
  end if;
  insert into public.document_versions (organization_id, meeting_id, minutes_id, version, content_md, source, note, created_by)
  values (v_min.organization_id, v_min.meeting_id, v_min.id, v_min.current_version + 1, v_content, 'restore',
          'Restaurada da versão ' || p_version, (select auth.uid()));
  update public.meeting_minutes set current_version = current_version + 1, status = 'draft' where id = v_min.id;
  return v_min.current_version + 1;
end;
$$;

create or replace function public.update_minutes_settings(p_minutes uuid, p_header text, p_footer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_min public.meeting_minutes;
begin
  select * into v_min from public.meeting_minutes where id = p_minutes;
  if v_min.id is null or not private.can_edit_meeting(v_min.meeting_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.meeting_minutes
  set header_text = left(nullif(trim(p_header), ''), 200), footer_text = left(nullif(trim(p_footer), ''), 200)
  where id = v_min.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Tarefas do plano de ação (spec 13)
-- p_fields: title, description, assignee_name, status, priority, due_at (ISO ou null), notes
-- -----------------------------------------------------------------------------
create or replace function public.update_action_item(p_id uuid, p_fields jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.action_items;
begin
  select * into v_t from public.action_items where id = p_id;
  if v_t.id is null or not (
    v_t.created_by = (select auth.uid()) or v_t.assignee_id = (select auth.uid())
    or (v_t.meeting_id is not null and private.can_edit_meeting(v_t.meeting_id))
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.action_items set
    title = case when p_fields ? 'title' then left(coalesce(nullif(trim(p_fields ->> 'title'), ''), title), 300) else title end,
    description = case when p_fields ? 'description' then left(nullif(trim(p_fields ->> 'description'), ''), 4000) else description end,
    assignee_name = case when p_fields ? 'assignee_name' then left(nullif(trim(p_fields ->> 'assignee_name'), ''), 120) else assignee_name end,
    status = case when p_fields ? 'status' then (p_fields ->> 'status')::public.task_status else status end,
    priority = case when p_fields ? 'priority' then (p_fields ->> 'priority')::public.task_priority else priority end,
    due_at = case when p_fields ? 'due_at' then (p_fields ->> 'due_at')::timestamptz else due_at end,
    notes = case when p_fields ? 'notes' then left(nullif(trim(p_fields ->> 'notes'), ''), 4000) else notes end,
    confirmed_at = case when p_fields ->> 'status' is not null and p_fields ->> 'status' <> 'awaiting_confirmation'
                        and confirmed_at is null then now() else confirmed_at end
  where id = p_id;
end;
$$;

create or replace function public.create_action_item(p_meeting uuid, p_title text, p_assignee text default null,
                                                     p_due_at timestamptz default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_meeting is not null and not private.can_edit_meeting(p_meeting) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.action_items (organization_id, meeting_id, created_by, title, assignee_name, due_at, status, confirmed_at)
  values (coalesce((select organization_id from public.meetings where id = p_meeting),
                   (select default_organization_id from public.profiles where id = (select auth.uid()))),
          p_meeting, (select auth.uid()), left(coalesce(nullif(trim(p_title), ''), 'Tarefa'), 300),
          left(nullif(trim(p_assignee), ''), 120), p_due_at, 'todo', now())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.delete_action_item(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.action_items;
begin
  select * into v_t from public.action_items where id = p_id;
  if v_t.id is null or not (
    v_t.created_by = (select auth.uid()) or (v_t.meeting_id is not null and private.can_edit_meeting(v_t.meeting_id))
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.action_items where id = p_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Compartilhamento
-- -----------------------------------------------------------------------------
create or replace function public.share_meeting(p_meeting uuid, p_email text, p_permission public.share_permission)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.meetings;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_id uuid;
begin
  select * into v_m from public.meetings where id = p_meeting and owner_id = (select auth.uid()) and deleted_at is null;
  if v_m.id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if v_email = lower(coalesce((select auth.jwt()) ->> 'email', '')) then
    raise exception 'self_share' using errcode = '22023';
  end if;
  update public.meeting_shares set permission = p_permission
  where meeting_id = p_meeting and email = v_email and revoked_at is null
  returning id into v_id;
  if v_id is null then
    insert into public.meeting_shares (organization_id, meeting_id, email, permission, created_by)
    values (v_m.organization_id, p_meeting, v_email, p_permission, (select auth.uid()))
    returning id into v_id;
  end if;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  values (v_m.organization_id, (select auth.uid()), 'meeting.shared', 'meeting', p_meeting,
          jsonb_build_object('permission', p_permission));
  return v_id;
end;
$$;

create or replace function public.revoke_share(p_share uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.meeting_shares;
begin
  select s.* into v_s from public.meeting_shares s join public.meetings m on m.id = s.meeting_id
  where s.id = p_share and m.owner_id = (select auth.uid());
  if v_s.id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.meeting_shares set revoked_at = now() where id = v_s.id and revoked_at is null;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id)
  values (v_s.organization_id, (select auth.uid()), 'meeting.share_revoked', 'meeting', v_s.meeting_id);
end;
$$;

create or replace function public.create_share_link(p_meeting uuid, p_days integer default 7,
                                                    p_include_transcript boolean default false)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.meetings;
  v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  select * into v_m from public.meetings where id = p_meeting and owner_id = (select auth.uid()) and deleted_at is null;
  if v_m.id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_days is null or p_days < 1 or p_days > 90 then
    raise exception 'invalid_days' using errcode = '22023';
  end if;
  insert into public.share_links (organization_id, meeting_id, token, include_transcript, expires_at, created_by)
  values (v_m.organization_id, p_meeting, v_token, coalesce(p_include_transcript, false),
          now() + make_interval(days => p_days), (select auth.uid()));
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  values (v_m.organization_id, (select auth.uid()), 'meeting.link_created', 'meeting', p_meeting,
          jsonb_build_object('days', p_days, 'transcript', p_include_transcript));
  return v_token;
end;
$$;

create or replace function public.revoke_share_link(p_link uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.share_links l set revoked_at = now()
  from public.meetings m
  where l.id = p_link and m.id = l.meeting_id and m.owner_id = (select auth.uid()) and l.revoked_at is null;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- Leitura pública por link (sem login): só leitura, só o necessário
create or replace function public.get_shared_meeting(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l public.share_links;
  v_m public.meetings;
  v_min public.meeting_minutes;
  v_version integer;
  v_doc text;
  v_summary jsonb;
  v_tasks jsonb;
  v_transcript jsonb;
begin
  if p_token is null or char_length(p_token) < 32 then
    return null;
  end if;
  select * into v_l from public.share_links where token = p_token;
  if v_l.id is null or v_l.revoked_at is not null or v_l.expires_at < now() then
    return null;
  end if;
  select * into v_m from public.meetings where id = v_l.meeting_id and deleted_at is null;
  if v_m.id is null then
    return null;
  end if;
  update public.share_links set access_count = access_count + 1, last_accessed_at = now() where id = v_l.id;

  select * into v_min from public.meeting_minutes where meeting_id = v_m.id;
  v_version := coalesce(v_min.approved_version, v_min.current_version);
  select content_md into v_doc from public.document_versions where minutes_id = v_min.id and version = v_version;
  select jsonb_build_object('resumo_executivo', content ->> 'resumo_executivo', 'is_test', is_test) into v_summary
  from public.summaries where meeting_id = v_m.id order by version desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('title', title, 'assignee', assignee_name, 'due_at', due_at,
                                               'due_text', due_text, 'status', status) order by created_at), '[]'::jsonb)
  into v_tasks from public.action_items where meeting_id = v_m.id and status <> 'canceled';
  if v_l.include_transcript then
    select coalesce(jsonb_agg(jsonb_build_object('start', s.start_seconds, 'speaker', private.speaker_name(s.speaker_id),
                                                 'text', s.text) order by s.start_seconds, s.created_at), '[]'::jsonb)
    into v_transcript
    from public.transcript_segments s join public.transcripts t on t.id = s.transcript_id and t.is_current
    where s.meeting_id = v_m.id;
  end if;

  return jsonb_build_object(
    'title', v_m.title, 'started_at', coalesce(v_m.started_at, v_m.created_at), 'duration_seconds', v_m.duration_seconds,
    'expires_at', v_l.expires_at,
    'minutes', case when v_min.id is null then null else jsonb_build_object(
      'number', v_min.number, 'content_md', v_doc, 'version', v_version,
      'approved', v_min.approved_version is not null, 'is_test', v_min.is_test,
      'header', v_min.header_text, 'footer', v_min.footer_text) end,
    'summary', v_summary, 'tasks', v_tasks, 'transcript', v_transcript
  );
end;
$$;

revoke all on function public.request_analysis, public.identify_speaker, public.reassign_segment, public.merge_speakers,
  public.split_segment, public.undo_speaker_change, public.edit_segment_text, public.save_minutes_version,
  public.approve_minutes, public.restore_minutes_version, public.update_minutes_settings, public.update_action_item,
  public.create_action_item, public.delete_action_item, public.share_meeting, public.revoke_share,
  public.create_share_link, public.revoke_share_link, public.get_shared_meeting from public;
grant execute on function public.request_analysis, public.identify_speaker, public.reassign_segment, public.merge_speakers,
  public.split_segment, public.undo_speaker_change, public.edit_segment_text, public.save_minutes_version,
  public.approve_minutes, public.restore_minutes_version, public.update_minutes_settings, public.update_action_item,
  public.create_action_item, public.delete_action_item, public.share_meeting, public.revoke_share,
  public.create_share_link, public.revoke_share_link to authenticated;
grant execute on function public.get_shared_meeting to anon, authenticated;
