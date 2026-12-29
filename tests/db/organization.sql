-- Testes da etapa 4: pastas, etiquetas, busca, lixeira, importação de transcrição
-- e chaves de API. Executa numa transação e desfaz no final.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('77777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'gil@teste.local', '{"full_name":"Gil"}', now(), now()),
  ('88888888-8888-8888-8888-888888888888', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hana@teste.local', '{"full_name":"Hana"}', now(), now());

create temp table t (k text primary key, v text);
grant all on t to authenticated, service_role, anon;

-- ---------------------------------------------------------------------------
-- Gil: importa uma transcrição, cria pastas e etiquetas
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated","email":"gil@teste.local"}', true);

do $$
declare v_org uuid; v_other uuid;
begin
  select default_organization_id into v_org from public.profiles where id = '77777777-7777-7777-7777-777777777777';
  select default_organization_id into v_other from public.profiles where id = '88888888-8888-8888-8888-888888888888';
  update public.profiles set default_organization_id = v_other where id = '77777777-7777-7777-7777-777777777777';
  if (select default_organization_id from public.profiles where id = '77777777-7777-7777-7777-777777777777') is distinct from v_org then
    raise exception 'usuário alterou sua organização padrão';
  end if;
  begin
    insert into public.organization_members (organization_id, user_id, role) values (v_org, '88888888-8888-8888-8888-888888888888', 'member');
    raise exception 'usuário adicionou membro sem convite';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.log_event('audit.event.invented', v_org);
    raise exception 'log_event aceitou uma ação inventada';
  exception when invalid_parameter_value then null;
  end;
  raise notice 'OK: organização padrão, convite de membros e catálogo de auditoria protegidos';
end $$;

do $$
declare r jsonb; v_m uuid; v_n int;
begin
  r := public.import_transcript('Reunião de locação', now() - interval '1 day', jsonb_build_object('format', 'srt', 'segments', jsonb_build_array(
    jsonb_build_object('start', 0, 'end', 4, 'speaker', 'Gil', 'text', 'Vamos revisar o contrato de locação do galpão.'),
    jsonb_build_object('start', 4, 'end', 8, 'speaker', 'Ivo', 'text', 'Concordo, o reajuste precisa mudar.'),
    jsonb_build_object('start', 8, 'end', 9, 'speaker', null, 'text', 'Sem nome.'))), false, null);
  v_m := (r ->> 'meeting_id')::uuid;
  if (r ->> 'segments')::int <> 3 or (r ->> 'speakers')::int <> 3 or r ->> 'job_id' is not null then
    raise exception 'import_transcript: %', r;
  end if;
  select count(*) into v_n from public.meetings where id = v_m and source = 'transcript' and status = 'ready' and duration_seconds = 9;
  if v_n <> 1 then raise exception 'conversa importada com dados errados'; end if;
  select count(*) into v_n
  from public.meeting_speakers s
  join public.participants p on p.id = s.participant_id
  where s.meeting_id = v_m and p.name in ('Gil', 'Ivo');
  if v_n <> 2 then raise exception 'nomes explícitos da transcrição não foram associados: %', v_n; end if;
  select count(*) into v_n from public.meeting_speakers s
  where s.meeting_id = v_m and s.label = 'Participante 3' and s.participant_id is null;
  if v_n <> 1 then raise exception 'voz sem nome recebeu identidade inventada'; end if;
  insert into t values ('m1', v_m::text);

  -- Com análise: cria o job de resumo (sem gastar transcrição)
  r := public.import_transcript('Segunda reunião', null, '{"format":"txt","segments":[{"start":0,"end":2,"speaker":"Gil","text":"Pauta curta."}]}', true, 'executiva');
  if r ->> 'job_id' is null then raise exception 'importar com análise deveria criar job: %', r; end if;
  insert into t values ('m2', r ->> 'meeting_id');

  begin
    perform public.import_transcript('Vazia', null, '{"segments":[]}', false, null);
    raise exception 'transcrição vazia foi aceita';
  exception when invalid_parameter_value then null;
  end;
  raise notice 'OK: importar transcrição pronta';
end $$;

do $$
declare v_org uuid; v_root uuid; v_sub uuid; v_tag uuid;
begin
  select default_organization_id into v_org from public.profiles where id = '77777777-7777-7777-7777-777777777777';
  insert into public.folders (organization_id, name) values (v_org, 'Clientes') returning id into v_root;
  insert into public.folders (organization_id, name, parent_id) values (v_org, 'Galpão', v_root) returning id into v_sub;
  begin
    insert into public.folders (organization_id, name, parent_id) values (v_org, 'Fundo demais', v_sub);
    raise exception 'subpasta de subpasta foi aceita';
  exception when invalid_parameter_value then null;
  end;
  begin
    insert into public.folders (organization_id, name) values (v_org, ' clientes ');
    raise exception 'pasta com nome repetido foi aceita';
  exception when unique_violation then null;
  end;
  update public.meetings set folder_id = v_sub where id = (select v::uuid from t where k = 'm1');
  insert into public.tags (organization_id, name, color_index) values (v_org, 'Contrato', 3) returning id into v_tag;
  insert into public.meeting_tags (meeting_id, tag_id) values ((select v::uuid from t where k = 'm1'), v_tag);
  insert into t values ('folder', v_root::text), ('sub', v_sub::text), ('tag', v_tag::text);
  raise notice 'OK: pastas (um nível de subpasta) e etiquetas';
end $$;

-- Busca no título e na transcrição, com trecho
do $$
declare r record;
begin
  select * into r from public.search_meetings('contrato', 10) limit 1;
  if r.meeting_id is distinct from (select v::uuid from t where k = 'm1') or r.snippet not ilike '%contrato%' or r.start_seconds <> 0 then
    raise exception 'busca na transcrição falhou: %', r;
  end if;
  if not exists (select 1 from public.search_meetings('segunda', 10) where meeting_id = (select v::uuid from t where k = 'm2')) then
    raise exception 'busca no título falhou';
  end if;
  if exists (select 1 from public.search_meetings('100%_', 10)) then raise exception 'curinga do LIKE não foi escapado'; end if;
  raise notice 'OK: busca global';
end $$;

-- ---------------------------------------------------------------------------
-- Hana não vê nem mexe no que é do Gil
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"88888888-8888-8888-8888-888888888888","role":"authenticated","email":"hana@teste.local"}', true);

do $$
declare v_org uuid; v_tag uuid; v_m uuid; v_n int;
begin
  if exists (select 1 from public.folders) or exists (select 1 from public.tags) or exists (select 1 from public.meeting_tags) then
    raise exception 'Hana viu pastas ou etiquetas do Gil';
  end if;
  if exists (select 1 from public.search_meetings('contrato', 10)) then raise exception 'Hana achou conversa do Gil na busca'; end if;

  select default_organization_id into v_org from public.profiles where id = '88888888-8888-8888-8888-888888888888';
  insert into public.tags (organization_id, name) values (v_org, 'Minha') returning id into v_tag;
  begin
    insert into public.meeting_tags (meeting_id, tag_id) values ((select v::uuid from t where k = 'm1'), v_tag);
    raise exception 'Hana etiquetou conversa do Gil';
  exception when insufficient_privilege then null;
  end;

  insert into public.meetings (organization_id, owner_id, title) values (v_org, '88888888-8888-8888-8888-888888888888', 'Da Hana') returning id into v_m;
  begin
    update public.meetings set folder_id = (select v::uuid from t where k = 'folder') where id = v_m;
    raise exception 'Hana usou pasta do Gil';
  exception when invalid_parameter_value then null;
  end;
  begin
    insert into public.folders (organization_id, name, parent_id) values (v_org, 'Intrusa', (select v::uuid from t where k = 'folder'));
    raise exception 'Hana criou subpasta na pasta do Gil';
  exception when invalid_parameter_value then null;
  end;

  update public.meetings set deleted_at = null where id = (select v::uuid from t where k = 'm1');
  get diagnostics v_n = row_count;
  if v_n <> 0 then raise exception 'Hana alterou conversa do Gil'; end if;
  if public.purge_meetings(array[(select v::uuid from t where k = 'm1')]) <> 0 then raise exception 'Hana apagou conversa do Gil'; end if;
  raise notice 'OK: organização isolada por usuário';
end $$;

-- ---------------------------------------------------------------------------
-- Lixeira: só apaga de vez o que está na lixeira
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated","email":"gil@teste.local"}', true);

do $$
declare v_m uuid := (select v::uuid from t where k = 'm1');
begin
  if public.purge_meetings(array[v_m]) <> 0 then raise exception 'apagou de vez sem passar pela lixeira'; end if;
  update public.meetings set deleted_at = now() where id = v_m;
  if public.trash_storage_paths(array[v_m]) <> '{}'::text[] then raise exception 'transcrição importada não tem arquivos'; end if;
  if not exists (select 1 from public.meetings where id = v_m and deleted_at is not null) then raise exception 'dono não vê a lixeira'; end if;
  if exists (select 1 from public.search_meetings('contrato', 10)) then raise exception 'busca mostrou item da lixeira'; end if;
  if public.purge_meetings(array[v_m]) <> 1 then raise exception 'exclusão definitiva falhou'; end if;
  if exists (select 1 from public.transcript_segments where meeting_id = v_m) or exists (select 1 from public.meeting_tags where meeting_id = v_m) then
    raise exception 'sobrou dado da conversa apagada';
  end if;
  if not exists (select 1 from public.folders where id = (select v::uuid from t where k = 'sub')) then raise exception 'pasta sumiu junto'; end if;
  raise notice 'OK: lixeira e exclusão definitiva';
end $$;

-- Apagar a pasta não apaga as conversas
do $$
declare v_m uuid := (select v::uuid from t where k = 'm2');
begin
  update public.meetings set folder_id = (select v::uuid from t where k = 'folder') where id = v_m;
  delete from public.folders where id = (select v::uuid from t where k = 'folder');
  if not exists (select 1 from public.meetings where id = v_m and folder_id is null) then raise exception 'conversa não voltou para Sem pasta'; end if;
  raise notice 'OK: apagar pasta preserva as conversas';
end $$;

-- ---------------------------------------------------------------------------
-- Chaves de API
-- ---------------------------------------------------------------------------
do $$
declare v_id uuid; v_hash text := encode(sha256('ge_chave_de_teste_do_gil_123456789012345'::bytea), 'hex');
begin
  v_id := public.create_api_key('Teste', array['read'], 30, 'ge_chave_de', v_hash);
  insert into t values ('key', v_id::text), ('hash', v_hash);
  if not exists (select 1 from public.api_keys where id = v_id and expires_at > now() + interval '29 days') then raise exception 'chave não criada'; end if;
  begin
    perform key_hash from public.api_keys;
    raise exception 'usuário leu o hash da chave';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.create_api_key('Ruim', array['admin'], null, 'ge_ruim_123', repeat('a', 64));
    raise exception 'escopo inválido aceito';
  exception when check_violation then null;
  end;
  begin
    perform public.authenticate_api_key(v_hash, 'api', 120);
    raise exception 'usuário comum chamou authenticate_api_key';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK: criar chave guarda só o hash';
end $$;

set local role service_role;
do $$
declare r jsonb; v_hash text := (select v from t where k = 'hash');
begin
  if not has_function_privilege('service_role', 'public.authenticate_api_key(text,text,integer)', 'EXECUTE') then
    raise exception 'service_role sem EXECUTE em authenticate_api_key';
  end if;
  r := public.authenticate_api_key(v_hash, 'mcp', 2);
  if (r ->> 'ok')::boolean is not true or r ->> 'user_id' <> '77777777-7777-7777-7777-777777777777' or r ->> 'email' <> 'gil@teste.local'
     or (r ->> 'allowed')::boolean is not true or r -> 'scopes' <> '["read"]'::jsonb then
    raise exception 'autenticação válida falhou: %', r;
  end if;
  perform public.authenticate_api_key(v_hash, 'mcp', 2);
  r := public.authenticate_api_key(v_hash, 'mcp', 2);
  if (r ->> 'allowed')::boolean or (r ->> 'remaining')::int <> 0 then raise exception 'limite por minuto não funcionou: %', r; end if;
  if not exists (select 1 from public.api_keys where key_hash = v_hash and last_used_via = 'mcp' and last_used_at is not null) then
    raise exception 'último uso não registrado';
  end if;
  r := public.authenticate_api_key(repeat('0', 64), 'api', 120);
  if r ->> 'reason' <> 'invalid' then raise exception 'chave falsa: %', r; end if;
  raise notice 'OK: autenticação e limite de requisições';
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"88888888-8888-8888-8888-888888888888","role":"authenticated","email":"hana@teste.local"}', true);
do $$
begin
  if exists (select 1 from public.api_keys) then raise exception 'Hana viu chave do Gil'; end if;
  begin
    perform public.revoke_api_key((select v::uuid from t where k = 'key'));
    raise exception 'Hana revogou chave do Gil';
  exception when no_data_found then null;
  end;
end $$;

select set_config('request.jwt.claims', '{"sub":"77777777-7777-7777-7777-777777777777","role":"authenticated","email":"gil@teste.local"}', true);
select public.revoke_api_key((select v::uuid from t where k = 'key'));
set local role service_role;
do $$
declare r jsonb := public.authenticate_api_key((select v from t where k = 'hash'), 'api', 120);
begin
  if r ->> 'reason' <> 'revoked' then raise exception 'chave revogada ainda funciona: %', r; end if;
  raise notice 'OK: revogar chave';
end $$;

rollback;
