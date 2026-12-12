-- Testes da etapa 2: registro de envio, limites do plano, duplicidade,
-- Storage privado, fila de processamento e isolamento entre usuários.
-- Executa numa transação e desfaz no final. Falha com exceção se algo der errado.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'carla@teste.local', '{"full_name":"Carla"}', now(), now()),
  ('44444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'davi@teste.local', '{"full_name":"Davi"}', now(), now());

create temp table t (k text primary key, v text);
grant all on t to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Carla registra e envia um arquivo
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

do $$
declare r jsonb; r2 jsonb; n int;
begin
  -- Tipo inválido
  begin
    perform public.register_upload('import', 'x', 'planilha.txt', 'text/plain', 100);
    raise exception 'aceitou tipo inválido';
  exception when others then
    if sqlerrm <> 'unsupported_type' then raise; end if;
  end;

  -- Acima do limite do plano (1 GB)
  begin
    perform public.register_upload('import', 'x', 'grande.mp3', 'audio/mpeg', 2147483648);
    raise exception 'aceitou arquivo acima do limite';
  exception when others then
    if sqlerrm <> 'file_too_large' then raise; end if;
  end;

  -- Duração acima de 4 h
  begin
    perform public.register_upload('import', 'x', 'longo.mp3', 'audio/mpeg', 1000, null, 'device', null, 5 * 3600);
    raise exception 'aceitou arquivo longo demais';
  exception when others then
    if sqlerrm <> 'too_long' then raise; end if;
  end;

  r := public.register_upload('import', 'Ligação com cliente', 'Call recording.m4a', 'audio/mp4', 1234,
                              repeat('a', 64), 'phone_call');
  if (r ->> 'duplicate')::boolean then raise exception 'primeiro envio marcado como duplicado'; end if;
  insert into t values ('rec', r ->> 'recording_id'), ('meeting', r ->> 'meeting_id'), ('path', r ->> 'storage_path');

  select count(*) into n from public.meetings where id = (r ->> 'meeting_id')::uuid and source = 'call_import' and status = 'draft';
  if n <> 1 then raise exception 'conversa não foi criada como ligação em envio'; end if;

  -- Mesmo arquivo ainda em envio: retoma o mesmo registro (não duplica)
  r2 := public.register_upload('import', 'Ligação com cliente', 'Call recording.m4a', 'audio/mp4', 1234, repeat('a', 64), 'phone_call');
  if not (r2 ->> 'resumed')::boolean or r2 ->> 'recording_id' <> r ->> 'recording_id' then
    raise exception 'envio interrompido não foi retomado';
  end if;

  -- Concluir sem o arquivo no Storage falha
  begin
    perform public.complete_upload((r ->> 'recording_id')::uuid);
    raise exception 'concluiu sem arquivo no Storage';
  exception when others then
    if sqlerrm <> 'upload_missing' then raise; end if;
  end;

  -- Carla não escreve direto em recordings nem na fila
  begin
    update public.recordings set status = 'ready' where id = (r ->> 'recording_id')::uuid;
    raise exception 'usuário alterou recordings diretamente';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.claim_processing_job(array['extract_audio']::public.job_kind[]);
    raise exception 'usuário chamou função do worker';
  exception when insufficient_privilege then null;
  end;

  raise notice 'OK: validação de tipo, tamanho, duração, retomada e proteção da fila';
end $$;

-- Upload no Storage: só no caminho da própria gravação em envio
do $$
declare v_path text := (select v from t where k = 'path');
begin
  begin
    insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('recordings', '00000000-0000-0000-0000-000000000000/33333333-3333-3333-3333-333333333333/x/original.m4a', auth.uid()::text, '{"size":1234}');
    raise exception 'enviou para caminho sem gravação registrada';
  exception when insufficient_privilege then null;
  end;
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('recordings', v_path, auth.uid()::text, '{"size":1234}');
  raise notice 'OK: Storage aceita só o caminho registrado';
end $$;

do $$
declare r jsonb; n int; d jsonb;
begin
  r := public.complete_upload((select v from t where k = 'rec')::uuid);
  if r ->> 'job_id' is null then raise exception 'job não criado'; end if;
  insert into t values ('job', r ->> 'job_id');

  -- Idempotente: concluir de novo não cria outro job
  perform public.complete_upload((select v from t where k = 'rec')::uuid);
  select count(*) into n from public.processing_jobs where meeting_id = (select v from t where k = 'meeting')::uuid;
  if n <> 1 then raise exception 'esperava 1 job, achei %', n; end if;

  select count(*) into n from public.meetings where id = (select v from t where k = 'meeting')::uuid and status = 'queued';
  if n <> 1 then raise exception 'conversa deveria estar na fila'; end if;

  -- Duplicidade por hash depois de concluído
  d := public.register_upload('import', 'De novo', 'copia.m4a', 'audio/mp4', 1234, repeat('a', 64), 'device');
  if not (d ->> 'duplicate')::boolean then raise exception 'duplicidade não detectada'; end if;
  if d ->> 'meeting_id' <> (select v from t where k = 'meeting') then raise exception 'duplicidade apontou conversa errada'; end if;

  -- Importar mesmo assim
  d := public.register_upload('import', 'De novo', 'copia.m4a', 'audio/mp4', 1234, repeat('a', 64), 'device', null, null, null, true);
  if (d ->> 'duplicate')::boolean then raise exception 'importar mesmo assim não funcionou'; end if;

  -- Notas e marcações
  insert into public.notes (organization_id, meeting_id, author_id, kind, offset_seconds, body, client_ref)
  select organization_id, id, owner_id, 'note', 12.5, 'Revisar proposta', 'n1' from public.meetings where id = (select v from t where k = 'meeting')::uuid;
  insert into public.notes (organization_id, meeting_id, author_id, kind, offset_seconds, client_ref)
  select organization_id, id, owner_id, 'bookmark', 30, 'b1' from public.meetings where id = (select v from t where k = 'meeting')::uuid;

  raise notice 'OK: conclusão idempotente, duplicidade por hash, importar mesmo assim, notas';
end $$;

-- ---------------------------------------------------------------------------
-- Davi não enxerga nada da Carla (nem no Storage)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);

do $$
declare n int;
begin
  select count(*) into n from public.recordings;
  if n <> 0 then raise exception 'Davi viu arquivos da Carla'; end if;
  select count(*) into n from public.notes;
  if n <> 0 then raise exception 'Davi viu notas da Carla'; end if;
  select count(*) into n from public.processing_jobs;
  if n <> 0 then raise exception 'Davi viu a fila da Carla'; end if;
  select count(*) into n from storage.objects where bucket_id = 'recordings';
  if n <> 0 then raise exception 'Davi viu arquivos da Carla no Storage'; end if;
  begin
    insert into public.notes (organization_id, meeting_id, author_id, kind, body)
    select organization_id, id, '44444444-4444-4444-4444-444444444444', 'note', 'invasão' from public.meetings where id = (select v from t where k = 'meeting')::uuid;
    if found then raise exception 'Davi escreveu nota na conversa da Carla'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.complete_upload((select v from t where k = 'rec')::uuid);
    raise exception 'Davi concluiu envio da Carla';
  exception when others then
    if sqlerrm <> 'not_found' then raise; end if;
  end;
  raise notice 'OK: isolamento de arquivos, notas, fila e Storage';
end $$;

-- ---------------------------------------------------------------------------
-- Worker (service_role): pegar job, falhar com retentativa, concluir
-- ---------------------------------------------------------------------------
reset role;
set local role service_role;

do $$
declare j public.processing_jobs; st public.job_status; n int;
begin
  select * into j from public.claim_processing_job(array['extract_audio']::public.job_kind[], (select v from t where k = 'job')::uuid);
  if j.id is null or j.status <> 'running' or j.attempts <> 1 then raise exception 'claim falhou'; end if;

  -- Ninguém pega o mesmo job duas vezes
  select count(*) into n from public.claim_processing_job(array['extract_audio']::public.job_kind[], j.id);
  if n <> 0 then raise exception 'job pego duas vezes'; end if;

  st := public.fail_processing_job(j.id, 'download_failed', 'Falha temporária', true);
  if st <> 'queued' then raise exception 'falha temporária deveria voltar para a fila'; end if;
  select count(*) into n from public.processing_jobs where id = j.id and run_after > now() + interval '20 seconds';
  if n <> 1 then raise exception 'sem espera crescente'; end if;

  update public.processing_jobs set run_after = now() where id = j.id;
  select * into j from public.claim_processing_job(array['extract_audio']::public.job_kind[], j.id);
  perform public.finish_processing_job(j.id, '{"duration_seconds": 42}');

  select count(*) into n from public.processing_jobs where meeting_id = j.meeting_id and kind = 'transcribe' and status = 'queued';
  if n <> 1 then raise exception 'job de transcrição não foi enfileirado'; end if;
  select count(*) into n from public.recordings where id = j.recording_id and status = 'ready';
  if n <> 1 then raise exception 'arquivo deveria ficar pronto'; end if;
  select count(*) into n from public.processing_errors where job_id = j.id;
  if n <> 1 then raise exception 'erro não registrado'; end if;

  raise notice 'OK: fila com bloqueio, retentativa com espera crescente e próxima etapa';
end $$;

-- Cota esgotada: próxima etapa fica "Aguardando cota" (spec 30.5)
do $$
declare v_rec uuid; v_org uuid; v_job uuid; j public.processing_jobs; n int;
begin
  select id, organization_id into v_rec, v_org from public.recordings where owner_id = '33333333-3333-3333-3333-333333333333' and status = 'uploading' limit 1;
  update public.recordings set status = 'uploaded' where id = v_rec;
  insert into public.usage_metrics (organization_id, period_start, transcription_seconds)
  values (v_org, private.current_period_start(v_org), 120 * 60)
  on conflict (organization_id, period_start) do update set transcription_seconds = 120 * 60;
  insert into public.processing_jobs (organization_id, meeting_id, recording_id, kind, idempotency_key)
  select organization_id, meeting_id, id, 'extract_audio', 'extract_audio:' || id from public.recordings where id = v_rec
  returning id into v_job;
  select * into j from public.claim_processing_job(array['extract_audio']::public.job_kind[], v_job);
  perform public.finish_processing_job(j.id);
  select count(*) into n from public.processing_jobs where recording_id = v_rec and kind = 'transcribe' and status = 'awaiting_quota';
  if n <> 1 then raise exception 'sem cota deveria aguardar (job %, rec %, kinds %)', j.recording_id, v_rec, (select string_agg(kind||':'||status, ',') from public.processing_jobs where recording_id = v_rec); end if;
  select count(*) into n from public.meetings where id = j.meeting_id and status = 'awaiting_quota';
  if n <> 1 then raise exception 'conversa deveria mostrar Aguardando cota'; end if;
  raise notice 'OK: sem cota, o áudio fica salvo e a transcrição aguarda';
end $$;

rollback;
