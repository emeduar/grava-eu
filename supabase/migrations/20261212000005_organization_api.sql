-- =============================================================================
-- Grava Eu — Etapa 4: histórico e organização (spec 16), API REST (spec 18),
-- MCP (spec 19) e importação de transcrições prontas.
--
-- Regras:
-- * Pastas (com subpastas de 1 nível) e etiquetas são pessoais (do dono).
-- * Lixeira: meetings.deleted_at. Restaurar limpa o campo. A exclusão
--   definitiva só vale para o que está na lixeira e apaga também os arquivos.
--   O que fica 30 dias na lixeira é apagado pelo worker (decisão 9).
-- * Chaves de API: o app guarda só o hash SHA-256; a chave aparece uma vez.
--   A API e o MCP agem como o próprio usuário (mesmo RLS do aplicativo).
-- =============================================================================

alter type public.meeting_source add value if not exists 'transcript';

-- -----------------------------------------------------------------------------
-- Pastas e subpastas
-- -----------------------------------------------------------------------------
create table public.folders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  parent_id uuid references public.folders (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);
create unique index folders_owner_name_key
  on public.folders (owner_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(trim(name)));
create index folders_parent_idx on public.folders (parent_id);
create trigger folders_updated_at before update on public.folders
  for each row execute function private.set_updated_at();

-- Só um nível de subpasta, e a pasta-mãe precisa ser do mesmo dono
create or replace function private.check_folder()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent public.folders;
begin
  if new.parent_id is not null then
    select * into v_parent from public.folders where id = new.parent_id;
    if v_parent.id is null or v_parent.owner_id <> new.owner_id then
      raise exception 'invalid_parent' using errcode = '22023';
    end if;
    if v_parent.parent_id is not null then
      raise exception 'too_deep' using errcode = '22023';
    end if;
    if exists (select 1 from public.folders c where c.parent_id = new.id) then
      raise exception 'too_deep' using errcode = '22023';
    end if;
    new.organization_id := v_parent.organization_id;
  end if;
  return new;
end;
$$;
create trigger folders_check before insert or update on public.folders
  for each row execute function private.check_folder();

-- -----------------------------------------------------------------------------
-- Etiquetas
-- -----------------------------------------------------------------------------
create table public.tags (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  color_index integer not null default 0 check (color_index between 0 and 11),
  created_at timestamptz not null default now()
);
create unique index tags_owner_name_key on public.tags (owner_id, lower(trim(name)));

create table public.meeting_tags (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (meeting_id, tag_id)
);
create index meeting_tags_tag_idx on public.meeting_tags (tag_id);

-- -----------------------------------------------------------------------------
-- Conversas: pasta e arquivamento (favorito e lixeira já existem)
-- -----------------------------------------------------------------------------
alter table public.meetings
  add column folder_id uuid references public.folders (id) on delete set null,
  add column archived_at timestamptz;
create index meetings_owner_folder_idx on public.meetings (owner_id, folder_id) where deleted_at is null;
create index meetings_owner_deleted_idx on public.meetings (owner_id, deleted_at) where deleted_at is not null;
create index meetings_title_search_idx on public.meetings using gin (to_tsvector('portuguese', title));

create or replace function private.check_meeting_folder()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.folder_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.folder_id is not distinct from old.folder_id then
      return new;
    end if;
  end if;
  if not exists (select 1 from public.folders f where f.id = new.folder_id and f.owner_id = new.owner_id) then
    raise exception 'invalid_folder' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger meetings_folder_check before insert or update of folder_id on public.meetings
  for each row execute function private.check_meeting_folder();

-- -----------------------------------------------------------------------------
-- RLS de organização
-- -----------------------------------------------------------------------------
alter table public.folders enable row level security;
alter table public.tags enable row level security;
alter table public.meeting_tags enable row level security;

create policy "folders_own" on public.folders
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and private.is_org_member(organization_id));

create policy "tags_own" on public.tags
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and private.is_org_member(organization_id));

create policy "meeting_tags_select" on public.meeting_tags
  for select to authenticated
  using (exists (select 1 from public.tags t where t.id = tag_id and t.owner_id = (select auth.uid())));
create policy "meeting_tags_insert" on public.meeting_tags
  for insert to authenticated
  with check (
    exists (select 1 from public.tags t where t.id = tag_id and t.owner_id = (select auth.uid()))
    and exists (select 1 from public.meetings m where m.id = meeting_id and m.owner_id = (select auth.uid()))
  );
create policy "meeting_tags_delete" on public.meeting_tags
  for delete to authenticated
  using (exists (select 1 from public.tags t where t.id = tag_id and t.owner_id = (select auth.uid())));

revoke all on public.folders, public.tags, public.meeting_tags from anon;
revoke update on public.meeting_tags from authenticated;

-- -----------------------------------------------------------------------------
-- Busca global (título + transcrição atual), respeitando o RLS de quem busca
-- -----------------------------------------------------------------------------
create or replace function private.like_escape(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(p, '\', '\\'), '%', '\%'), '_', '\_');
$$;

create or replace function public.search_meetings(p_query text, p_limit integer default 50)
returns table (meeting_id uuid, title text, snippet text, start_seconds numeric, rank real)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select websearch_to_tsquery('portuguese', left(trim(p_query), 200)) as tsq,
           '%' || private.like_escape(left(trim(p_query), 200)) || '%' as pat
  ),
  seg as (
    select distinct on (s.meeting_id) s.meeting_id, s.text, s.start_seconds,
           (ts_rank(to_tsvector('portuguese', s.text), q.tsq) + case when s.text ilike q.pat then 0.5 else 0 end)::real as rank
    from public.transcript_segments s
    join public.transcripts t on t.id = s.transcript_id and t.is_current
    cross join q
    where to_tsvector('portuguese', s.text) @@ q.tsq or s.text ilike q.pat
    order by s.meeting_id, 4 desc, s.start_seconds
  )
  select m.id, m.title, seg.text, seg.start_seconds,
         (coalesce(seg.rank, 0) + case when m.title ilike q.pat then 2 else 0 end)::real
  from public.meetings m
  cross join q
  left join seg on seg.meeting_id = m.id
  where m.deleted_at is null
    and char_length(trim(p_query)) >= 2
    and (m.title ilike q.pat or seg.meeting_id is not null)
  order by 5 desc, m.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;
revoke all on function public.search_meetings(text, integer) from public, anon;
grant execute on function public.search_meetings(text, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- Lixeira: exclusão definitiva (só do que já está na lixeira)
-- 1) trash_storage_paths devolve os arquivos para o app apagar no Storage;
-- 2) purge_meetings apaga as conversas (e, em cascata, tudo o que é delas).
-- -----------------------------------------------------------------------------
create or replace function private.can_delete_object(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.recordings r
    join public.meetings m on m.id = r.meeting_id
    where (r.storage_path = p_name or r.audio_path = p_name)
      and m.owner_id = (select auth.uid())
      and m.deleted_at is not null
  );
$$;
grant execute on function private.can_delete_object(text) to authenticated;

create policy "recordings_objects_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'recordings' and private.can_delete_object(name));

-- O Storage confere SELECT antes de apagar: o dono continua lendo os arquivos da lixeira
drop policy "recordings_objects_select" on storage.objects;
create policy "recordings_objects_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'recordings'
         and (private.can_read_object(name) or private.can_upload_object(name) or private.can_delete_object(name)));

create or replace function public.trash_storage_paths(p_ids uuid[])
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(p), '{}')
  from (
    select r.storage_path as p from public.recordings r join public.meetings m on m.id = r.meeting_id
    where m.id = any (p_ids) and m.owner_id = (select auth.uid()) and m.deleted_at is not null
    union
    select r.audio_path from public.recordings r join public.meetings m on m.id = r.meeting_id
    where m.id = any (p_ids) and m.owner_id = (select auth.uid()) and m.deleted_at is not null and r.audio_path is not null
  ) x;
$$;
revoke all on function public.trash_storage_paths(uuid[]) from public, anon;
grant execute on function public.trash_storage_paths(uuid[]) to authenticated;

create or replace function public.purge_meetings(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_org uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select organization_id into v_org from public.meetings
  where id = any (p_ids) and owner_id = (select auth.uid()) and deleted_at is not null limit 1;
  with del as (
    delete from public.meetings
    where id = any (p_ids) and owner_id = (select auth.uid()) and deleted_at is not null
    returning id
  )
  select count(*) into v_count from del;
  if v_count > 0 then
    insert into public.audit_logs (organization_id, user_id, action, entity_type, metadata)
    values (v_org, (select auth.uid()), 'meeting.purged', 'meeting', jsonb_build_object('count', v_count));
  end if;
  return v_count;
end;
$$;
revoke all on function public.purge_meetings(uuid[]) from public, anon;
grant execute on function public.purge_meetings(uuid[]) to authenticated;

-- Worker: lixeira com mais de 30 dias (decisão 9). Devolve os arquivos apagados.
create or replace function public.purge_expired_trash(p_days integer default 30)
returns table (meeting_id uuid, paths text[])
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with expired as (
    select m.id from public.meetings m
    where m.deleted_at is not null and m.deleted_at < now() - make_interval(days => greatest(p_days, 1))
    limit 200
  ),
  files as (
    select e.id,
           coalesce(array_agg(x.p) filter (where x.p is not null), '{}') as paths
    from expired e
    left join lateral (
      select r.storage_path as p from public.recordings r where r.meeting_id = e.id
      union all
      select r.audio_path from public.recordings r where r.meeting_id = e.id and r.audio_path is not null
    ) x on true
    group by e.id
  ),
  del as (
    delete from public.meetings m using files f where m.id = f.id returning m.id
  )
  select f.id, f.paths from files f join del on del.id = f.id;
end;
$$;
revoke all on function public.purge_expired_trash(integer) from public, anon, authenticated;
grant execute on function public.purge_expired_trash(integer) to service_role;

-- -----------------------------------------------------------------------------
-- Importação de transcrição pronta (TXT, SRT, VTT, JSON)
-- p_payload: {format, language, segments: [{start, end, speaker, text}]}
-- -----------------------------------------------------------------------------
create or replace function public.import_transcript(
  p_title text,
  p_started_at timestamptz,
  p_payload jsonb,
  p_analyze boolean default true,
  p_template text default 'formal'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org uuid;
  v_meeting uuid;
  v_tr uuid;
  v_job uuid;
  v_seg jsonb;
  v_label text;
  v_speaker uuid;
  v_map jsonb := '{}'::jsonb;
  v_n integer := 0;
  v_count integer := 0;
  v_duration numeric := 0;
  v_segments jsonb := coalesce(p_payload -> 'segments', '[]'::jsonb);
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select default_organization_id into v_org from public.profiles where id = v_uid;
  if v_org is null or not private.has_org_role(v_org, array['admin', 'manager', 'member']::public.org_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(v_segments) <> 'array' or jsonb_array_length(v_segments) = 0 then
    raise exception 'empty_transcript' using errcode = '22023';
  end if;
  if jsonb_array_length(v_segments) > 20000 then
    raise exception 'too_many_segments' using errcode = '22023';
  end if;
  if p_template is not null and p_template not in ('formal', 'executiva', 'simplificada', 'administrativa', 'comercial',
       'diretoria', 'assembleia', 'condominio', 'projetos', 'personalizado') then
    raise exception 'invalid_template' using errcode = '22023';
  end if;

  select coalesce(max(greatest((s ->> 'end')::numeric, (s ->> 'start')::numeric, 0)), 0) into v_duration
  from jsonb_array_elements(v_segments) s;

  insert into public.meetings (organization_id, owner_id, title, source, status, started_at, duration_seconds)
  values (v_org, v_uid, left(coalesce(nullif(trim(p_title), ''), 'Transcrição importada'), 200), 'transcript',
          case when p_analyze then 'queued' else 'ready' end::public.meeting_status,
          coalesce(p_started_at, now()), case when v_duration > 0 then ceil(v_duration)::integer end)
  returning id into v_meeting;

  insert into public.transcripts (organization_id, meeting_id, version, provider, model, language, duration_seconds)
  values (v_org, v_meeting, 1, 'importado', left(coalesce(p_payload ->> 'format', 'txt'), 80),
          left(coalesce(p_payload ->> 'language', 'pt-BR'), 20), nullif(v_duration, 0))
  returning id into v_tr;

  for v_seg in select * from jsonb_array_elements(v_segments) loop
    v_label := left(nullif(trim(coalesce(v_seg ->> 'speaker', '')), ''), 60);
    if coalesce(v_label, '?') = '?' then
      v_label := '?';
    end if;
    if v_map ? v_label then
      v_speaker := (v_map ->> v_label)::uuid;
    else
      v_n := v_n + 1;
      insert into public.meeting_speakers (organization_id, meeting_id, transcript_id, provider_label, label, color_index)
      values (v_org, v_meeting, v_tr, v_label, case when v_label = '?' then 'Participante ' || v_n else v_label end, v_n - 1)
      returning id into v_speaker;
      v_map := v_map || jsonb_build_object(v_label, v_speaker);
    end if;
    insert into public.transcript_segments (organization_id, meeting_id, transcript_id, start_seconds, end_seconds,
                                            speaker_id, original_speaker_id, text, flags)
    values (v_org, v_meeting, v_tr, greatest(coalesce((v_seg ->> 'start')::numeric, 0), 0),
            greatest(coalesce((v_seg ->> 'end')::numeric, 0), coalesce((v_seg ->> 'start')::numeric, 0), 0),
            v_speaker, v_speaker, left(coalesce(v_seg ->> 'text', ''), 20000), '{}');
    v_count := v_count + 1;
  end loop;

  if p_analyze then
    insert into public.processing_jobs (organization_id, meeting_id, created_by, kind, idempotency_key, payload)
    values (v_org, v_meeting, v_uid, 'summarize', 'summarize:' || v_meeting || ':import',
            jsonb_build_object('template', coalesce(p_template, 'formal')))
    returning id into v_job;
  end if;

  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  values (v_org, v_uid, 'transcript.imported', 'meeting', v_meeting,
          jsonb_build_object('format', p_payload ->> 'format', 'segments', v_count, 'speakers', v_n, 'analyze', p_analyze));

  return jsonb_build_object('meeting_id', v_meeting, 'transcript_id', v_tr, 'job_id', v_job,
                            'segments', v_count, 'speakers', v_n);
end;
$$;
revoke all on function public.import_transcript(text, timestamptz, jsonb, boolean, text) from public, anon;
grant execute on function public.import_transcript(text, timestamptz, jsonb, boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Chaves de API (spec 18.2): só o hash fica guardado
-- -----------------------------------------------------------------------------
create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  prefix text not null check (char_length(prefix) between 8 and 20),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  scopes text[] not null default '{read}'
    check (cardinality(scopes) > 0 and scopes <@ array['read', 'write']::text[]),
  expires_at timestamptz,
  last_used_at timestamptz,
  last_used_via text check (last_used_via is null or last_used_via in ('api', 'mcp')),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index api_keys_user_idx on public.api_keys (user_id, created_at desc);

alter table public.api_keys enable row level security;
create policy "api_keys_select_own" on public.api_keys
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.api_keys from anon, authenticated;
grant select (id, organization_id, user_id, name, prefix, scopes, expires_at, last_used_at, last_used_via, revoked_at, created_at)
  on public.api_keys to authenticated;

create or replace function public.create_api_key(
  p_name text,
  p_scopes text[],
  p_expires_days integer,
  p_prefix text,
  p_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org uuid;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select default_organization_id into v_org from public.profiles where id = v_uid;
  if v_org is null or not private.is_org_member(v_org) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if (select count(*) from public.api_keys where user_id = v_uid and revoked_at is null
      and (expires_at is null or expires_at > now())) >= 10 then
    raise exception 'too_many_keys' using errcode = '22023';
  end if;
  if p_expires_days is not null and (p_expires_days < 1 or p_expires_days > 365) then
    raise exception 'invalid_expiration' using errcode = '22023';
  end if;
  insert into public.api_keys (organization_id, user_id, name, prefix, key_hash, scopes, expires_at)
  values (v_org, v_uid, trim(p_name), p_prefix, p_hash, p_scopes,
          case when p_expires_days is not null then now() + make_interval(days => p_expires_days) end)
  returning id into v_id;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  values (v_org, v_uid, 'api_key.created', 'api_key', v_id, jsonb_build_object('scopes', p_scopes, 'expires_days', p_expires_days));
  return v_id;
end;
$$;
revoke all on function public.create_api_key(text, text[], integer, text, text) from public, anon;
grant execute on function public.create_api_key(text, text[], integer, text, text) to authenticated;

create or replace function public.revoke_api_key(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key public.api_keys;
begin
  update public.api_keys set revoked_at = now()
  where id = p_id and user_id = (select auth.uid()) and revoked_at is null
  returning * into v_key;
  if v_key.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id)
  values (v_key.organization_id, v_key.user_id, 'api_key.revoked', 'api_key', v_key.id);
end;
$$;
revoke all on function public.revoke_api_key(uuid) from public, anon;
grant execute on function public.revoke_api_key(uuid) to authenticated;

-- Limite de requisições por chave (janela de 1 minuto)
create table public.api_rate_limits (
  key_id uuid not null references public.api_keys (id) on delete cascade,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key_id, window_start)
);
alter table public.api_rate_limits enable row level security;
revoke all on public.api_rate_limits from anon, authenticated;

-- Idempotência de POST (cabeçalho Idempotency-Key), guardada por 24 h
create table public.api_idempotency (
  key_id uuid not null references public.api_keys (id) on delete cascade,
  idem_key text not null check (char_length(idem_key) between 1 and 200),
  request_hash text not null,
  status integer not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (key_id, idem_key)
);
alter table public.api_idempotency enable row level security;
revoke all on public.api_idempotency from anon, authenticated;

-- Usada só pelo servidor (service_role): confere a chave e conta a requisição
create or replace function public.authenticate_api_key(p_hash text, p_via text, p_limit integer default 120)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key public.api_keys;
  v_window timestamptz := date_trunc('minute', now());
  v_hits integer;
  v_email text;
begin
  select * into v_key from public.api_keys where key_hash = p_hash;
  if v_key.id is null or v_key.revoked_at is not null or (v_key.expires_at is not null and v_key.expires_at <= now()) then
    return jsonb_build_object('ok', false, 'reason',
      case when v_key.id is null then 'invalid' when v_key.revoked_at is not null then 'revoked' else 'expired' end);
  end if;
  if not exists (select 1 from public.organization_members m
                 where m.organization_id = v_key.organization_id and m.user_id = v_key.user_id) then
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;

  insert into public.api_rate_limits (key_id, window_start, hits) values (v_key.id, v_window, 1)
  on conflict (key_id, window_start) do update set hits = public.api_rate_limits.hits + 1
  returning hits into v_hits;
  delete from public.api_rate_limits where key_id = v_key.id and window_start < v_window - interval '5 minutes';

  if v_key.last_used_at is null or v_key.last_used_at < now() - interval '1 minute' or v_key.last_used_via is distinct from p_via then
    update public.api_keys set last_used_at = now(), last_used_via = p_via where id = v_key.id;
  end if;
  select email into v_email from auth.users where id = v_key.user_id;

  return jsonb_build_object('ok', true, 'key_id', v_key.id, 'user_id', v_key.user_id, 'email', v_email,
                            'organization_id', v_key.organization_id, 'scopes', to_jsonb(v_key.scopes),
                            'limit', p_limit, 'remaining', greatest(p_limit - v_hits, 0),
                            'allowed', v_hits <= p_limit);
end;
$$;
revoke all on function public.authenticate_api_key(text, text, integer) from public, anon, authenticated;
grant execute on function public.authenticate_api_key(text, text, integer) to service_role;

create or replace function public.cleanup_api_idempotency()
returns integer
language sql
security definer
set search_path = ''
as $$
  with d as (delete from public.api_idempotency where created_at < now() - interval '24 hours' returning 1)
  select count(*)::integer from d;
$$;
revoke all on function public.cleanup_api_idempotency() from public, anon, authenticated;
grant execute on function public.cleanup_api_idempotency() to service_role;
