-- =============================================================================
-- Grava Eu — Painel de administração e localização das gravações.
--
-- * Administrador da plataforma: profiles.is_platform_admin (já existe e o
--   usuário não consegue mudar sozinho: trigger protect_profile_columns).
--   As funções admin_* conferem isso e registram cada consulta em audit_logs.
--   Elas mostram dados de conta e números de uso, nunca o conteúdo das conversas.
-- * Cidade no perfil (opcional), para o painel.
-- * Localização da gravação: guardada na conversa só com a permissão do
--   navegador; o dono pode apagar. Não aparece em links compartilhados nem na API.
-- =============================================================================

alter table public.profiles
  add column city text check (city is null or char_length(city) <= 120);

-- Tabela própria (e não colunas em meetings): quem pode ler a conversa
-- (compartilhamento, gestores da organização) NÃO vê onde ela foi gravada.
create table public.meeting_locations (
  meeting_id uuid primary key references public.meetings (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy_m real check (accuracy_m is null or accuracy_m >= 0),
  label text check (label is null or char_length(label) <= 300),
  city text check (city is null or char_length(city) <= 120),
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index meeting_locations_owner_city_idx on public.meeting_locations (owner_id, city);

alter table public.meeting_locations enable row level security;
create policy "meeting_locations_owner_all" on public.meeting_locations
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.meetings m where m.id = meeting_id and m.owner_id = (select auth.uid()))
  );
revoke all on public.meeting_locations from anon;

-- -----------------------------------------------------------------------------
-- Administração
-- -----------------------------------------------------------------------------
create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_platform_admin from public.profiles p where p.id = (select auth.uid())), false);
$$;
grant execute on function private.is_platform_admin() to authenticated;

create or replace function public.admin_overview()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_result jsonb;
begin
  if v_uid is null or not private.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'users', (select count(*) from auth.users),
    'users_7d', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'users_30d', (select count(*) from auth.users where created_at >= now() - interval '30 days'),
    'active_30d', (select count(*) from auth.users where last_sign_in_at >= now() - interval '30 days'),
    'meetings', (select count(*) from public.meetings where deleted_at is null),
    'meetings_30d', (select count(*) from public.meetings where deleted_at is null and created_at >= now() - interval '30 days'),
    'seconds', (select coalesce(sum(duration_seconds), 0) from public.meetings where deleted_at is null),
    'storage_bytes', (select coalesce(sum(size_bytes), 0) from public.recordings where deleted_at is null and status <> 'failed')
  ) into v_result;

  insert into public.audit_logs (user_id, action, entity_type, metadata)
  values (v_uid, 'admin.overview_viewed', 'platform', '{}'::jsonb);
  return v_result;
end;
$$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

create or replace function public.admin_list_users(
  p_search text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_q text := nullif(trim(coalesce(p_search, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 1000);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_rows jsonb;
begin
  if v_uid is null or not private.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with base as (
    select u.id, u.email::text as email, u.created_at, u.last_sign_in_at,
           p.full_name, p.display_name, p.phone, p.company, p.job_title, p.city, p.is_platform_admin,
           p.default_organization_id
    from auth.users u
    left join public.profiles p on p.id = u.id
    where v_q is null
       or u.email ilike '%' || v_q || '%'
       or p.full_name ilike '%' || v_q || '%'
       or p.company ilike '%' || v_q || '%'
       or p.job_title ilike '%' || v_q || '%'
       or p.city ilike '%' || v_q || '%'
  )
  select count(*) into v_total from base;

  with base as (
    select u.id, u.email::text as email, u.created_at, u.last_sign_in_at,
           p.full_name, p.display_name, p.phone, p.company, p.job_title, p.city, p.is_platform_admin,
           p.default_organization_id
    from auth.users u
    left join public.profiles p on p.id = u.id
    where v_q is null
       or u.email ilike '%' || v_q || '%'
       or p.full_name ilike '%' || v_q || '%'
       or p.company ilike '%' || v_q || '%'
       or p.job_title ilike '%' || v_q || '%'
       or p.city ilike '%' || v_q || '%'
    order by u.created_at desc
    limit v_limit offset v_offset
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id,
    'email', b.email,
    'full_name', b.full_name,
    'display_name', b.display_name,
    'phone', b.phone,
    'company', b.company,
    'job_title', b.job_title,
    'city', b.city,
    'last_recording_city', (
      select l.city from public.meeting_locations l
      join public.meetings m on m.id = l.meeting_id
      where l.owner_id = b.id and l.city is not null and m.deleted_at is null
      order by l.captured_at desc limit 1
    ),
    'is_admin', coalesce(b.is_platform_admin, false),
    'plan', (
      select pl.name from public.subscriptions s join public.plans pl on pl.id = s.plan_id
      where s.organization_id = b.default_organization_id
    ),
    'created_at', b.created_at,
    'last_sign_in_at', b.last_sign_in_at,
    'meetings', (select count(*) from public.meetings m where m.owner_id = b.id and m.deleted_at is null),
    'seconds', (select coalesce(sum(m.duration_seconds), 0) from public.meetings m where m.owner_id = b.id and m.deleted_at is null),
    'storage_bytes', (
      select coalesce(sum(r.size_bytes), 0) from public.recordings r
      where r.owner_id = b.id and r.deleted_at is null and r.status <> 'failed'
    )
  ) order by b.created_at desc), '[]'::jsonb) into v_rows
  from base b;

  insert into public.audit_logs (user_id, action, entity_type, metadata)
  values (v_uid, 'admin.users_listed', 'platform',
          jsonb_build_object('search', v_q, 'limit', v_limit, 'offset', v_offset));

  return jsonb_build_object('total', v_total, 'rows', v_rows);
end;
$$;
revoke all on function public.admin_list_users(text, integer, integer) from public, anon;
grant execute on function public.admin_list_users(text, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Texto ao vivo: reserva atômica de token (1 a cada 15 s, até 40 por dia).
-- Confere e registra na mesma transação, com trava por usuário.
-- ---------------------------------------------------------------------------
create or replace function public.reserve_realtime_token()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_last timestamptz;
  v_count int;
begin
  if v_uid is null then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('realtime:' || v_uid::text, 0));
  select max(created_at), count(*) into v_last, v_count
  from public.audit_logs
  where user_id = v_uid and action = 'realtime.token_issued' and created_at > now() - interval '1 day';
  if v_count >= 40 or (v_last is not null and v_last > now() - interval '15 seconds') then
    return false;
  end if;
  -- A organização vem do próprio perfil (não do pedido), para não gravar registro em organização alheia.
  insert into public.audit_logs (organization_id, user_id, action)
  values ((select default_organization_id from public.profiles where id = v_uid), v_uid, 'realtime.token_issued');
  return true;
end;
$$;
revoke execute on function public.reserve_realtime_token() from public, anon;
grant execute on function public.reserve_realtime_token() to authenticated;
