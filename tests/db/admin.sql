-- Testes do painel de administração e da localização. Executa numa transação e desfaz no final.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'adm@teste.local', '{"full_name":"Adm"}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bia@teste.local', '{"full_name":"Bia"}', now(), now());

-- Só o banco (service role) promove alguém a administrador
update public.profiles set is_platform_admin = true where id = 'aaaaaaaa-0000-0000-0000-00000000000a';

set local role authenticated;

-- Bia não é admin: não vê o painel e não consegue se promover
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}', true);
do $$
begin
  begin
    perform public.admin_overview();
    raise exception 'usuária comum viu o painel';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_list_users(null, 10, 0);
    raise exception 'usuária comum listou usuários';
  exception when insufficient_privilege then null;
  end;
  update public.profiles set is_platform_admin = true, city = 'Recife', job_title = 'Gerente' where id = auth.uid();
  if (select is_platform_admin from public.profiles where id = auth.uid()) then
    raise exception 'usuária conseguiu se promover a admin';
  end if;
  if (select city from public.profiles where id = auth.uid()) <> 'Recife' then
    raise exception 'cidade do perfil não foi salva';
  end if;
  raise notice 'OK: usuária comum sem acesso ao painel';
end $$;

-- Localização: o dono grava e apaga; par lat/lng obrigatório
do $$
declare v_org uuid; v_m uuid;
begin
  select default_organization_id into v_org from public.profiles where id = auth.uid();
  insert into public.meetings (organization_id, owner_id, title) values (v_org, auth.uid(), 'Reunião com local') returning id into v_m;
  insert into public.meeting_locations (meeting_id, owner_id, lat, lng, city, label)
  values (v_m, auth.uid(), -8.05, -34.9, 'Recife', 'Boa Viagem, Recife');
  delete from public.meeting_locations where meeting_id = v_m;
  insert into public.meeting_locations (meeting_id, owner_id, lat, lng, city) values (v_m, auth.uid(), -8.05, -34.9, 'Recife');
  perform set_config('t.m', v_m::text, true);
  raise notice 'OK: localização da conversa';
end $$;

-- Outra pessoa não vê nem grava a localização da conversa da Bia
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.meeting_locations) then raise exception 'localização vazou para outra pessoa'; end if;
  begin
    insert into public.meeting_locations (meeting_id, owner_id, lat, lng)
    values (current_setting('t.m')::uuid, auth.uid(), 0, 0);
    raise exception 'gravou localização em conversa alheia';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK: localização só para o dono';
end $$;

-- Texto ao vivo: 1 token a cada 15 s
do $$
begin
  if not public.reserve_realtime_token(null) then raise exception 'primeiro token negado'; end if;
  if public.reserve_realtime_token(null) then raise exception 'segundo token em menos de 15 s liberado'; end if;
  raise notice 'OK: limite do texto ao vivo';
end $$;

-- Admin vê números e a lista, com cidade da última gravação
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}', true);
do $$
declare o jsonb; l jsonb; bia jsonb;
begin
  o := public.admin_overview();
  if (o ->> 'users')::int < 2 or (o ->> 'meetings')::int < 1 then raise exception 'painel com números errados: %', o; end if;
  l := public.admin_list_users('bia', 10, 0);
  if (l ->> 'total')::int <> 1 then raise exception 'busca por nome falhou: %', l; end if;
  bia := l -> 'rows' -> 0;
  if bia ->> 'email' <> 'bia@teste.local' or bia ->> 'city' <> 'Recife' or bia ->> 'job_title' <> 'Gerente'
     or bia ->> 'last_recording_city' <> 'Recife' or (bia ->> 'meetings')::int <> 1 or (bia ->> 'is_admin')::boolean then
    raise exception 'dados da usuária errados: %', bia;
  end if;
  if (public.admin_list_users('recife', 10, 0) ->> 'total')::int <> 1 then raise exception 'busca por cidade falhou'; end if;
  if not exists (select 1 from public.audit_logs where action = 'admin.users_listed' and user_id = auth.uid()) then
    raise exception 'consulta do admin não ficou registrada';
  end if;
  raise notice 'OK: painel de administração';
end $$;

rollback;
