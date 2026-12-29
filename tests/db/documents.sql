-- Testes da etapa 3: transcrição, participantes (com histórico e desfazer),
-- ata com versões e aprovação, compartilhamento por e-mail e por link.
-- Executa numa transação e desfaz no final. Falha com exceção se algo der errado.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('55555555-5555-5555-5555-555555555555', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'elisa@teste.local', '{"full_name":"Elisa"}', now(), now()),
  ('66666666-6666-6666-6666-666666666666', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fabio@teste.local', '{"full_name":"Fabio"}', now(), now());

create temp table t (k text primary key, v text);
grant all on t to authenticated, service_role, anon;

-- Conversa da Elisa com transcrição e análise (como o worker faria)
do $$
declare v_org uuid; v_m uuid; v_j uuid; r jsonb;
begin
  select default_organization_id into v_org from public.profiles where id = '55555555-5555-5555-5555-555555555555';
  insert into public.meetings (organization_id, owner_id, title, status) values (v_org, '55555555-5555-5555-5555-555555555555', 'Reunião da Elisa', 'queued')
  returning id into v_m;
  insert into public.processing_jobs (organization_id, meeting_id, kind, idempotency_key, status)
  values (v_org, v_m, 'transcribe', 'transcribe:test:' || v_m, 'running') returning id into v_j;
  r := public.save_transcript(v_j, jsonb_build_object('provider', 'fixture', 'model', 'fixture-v1', 'is_test', true,
    'duration_seconds', 30, 'segments', jsonb_build_array(
      jsonb_build_object('start', 0, 'end', 5, 'speaker', '0', 'text', 'Bom dia, Participante 2.', 'flags', '[]'::jsonb),
      jsonb_build_object('start', 5, 'end', 10, 'speaker', '1', 'text', 'Eu vou enviar o contrato até sexta-feira.', 'flags', '[]'::jsonb),
      jsonb_build_object('start', 10, 'end', 15, 'speaker', '0', 'text', 'Combinado.', 'flags', '[]'::jsonb),
      jsonb_build_object('start', 15, 'end', 20, 'speaker', '1', 'text', 'Mais uma coisa: o prazo é curto.', 'flags', '["review"]'::jsonb))));
  if (r ->> 'speakers')::int <> 2 or (r ->> 'segments')::int <> 4 then raise exception 'save_transcript: %', r; end if;
  perform public.finish_processing_job(v_j, jsonb_build_object('duration_seconds', 30));

  select id into v_j from public.processing_jobs where meeting_id = v_m and kind = 'summarize';
  if v_j is null then raise exception 'a análise não foi enfileirada depois da transcrição'; end if;
  update public.processing_jobs set status = 'running' where id = v_j;
  r := public.save_analysis(v_j, jsonb_build_object('provider', 'fixture', 'model', 'fixture-v1', 'is_test', true,
    'template', 'formal', 'content', '{"titulo": "Teste"}'::jsonb,
    'minutes_md', E'# ATA DE REUNIÃO Nº {{NUMERO}}\n\n| Atividade | Responsável | Prazo |\n|---|---|---|\n| Enviar contrato | Participante 2 | 18/12/2026 |',
    'tasks', jsonb_build_array(jsonb_build_object('title', 'Enviar contrato', 'assignee_name', 'Participante 2',
      'due_text', 'até sexta-feira', 'due_date', '2026-12-18', 'evidence', '[]'::jsonb))));
  perform public.finish_processing_job(v_j);
  if (select status from public.meetings where id = v_m) <> 'ready' then raise exception 'conversa não ficou pronta'; end if;
  if (select content_md from public.document_versions where meeting_id = v_m and version = 1) not like '%Nº 001/2026%' then
    raise exception 'número da ata não foi preenchido';
  end if;
  if (select status from public.action_items where meeting_id = v_m) <> 'awaiting_confirmation' then
    raise exception 'tarefa da IA deveria aguardar confirmação';
  end if;
  if (select transcription_seconds from public.usage_metrics where organization_id = v_org) < 30 then
    raise exception 'consumo de minutos não foi registrado';
  end if;
  insert into t values ('meeting', v_m);
  raise notice 'OK: transcrição → análise → ata em rascunho e tarefas aguardando confirmação';
end $$;

-- ---------------------------------------------------------------------------
-- Fabio (sem compartilhamento) não vê nem altera nada
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated","email":"fabio@teste.local"}', true);
do $$
declare v_m uuid := (select v::uuid from t where k = 'meeting'); n int; v_sp uuid;
begin
  select count(*) into n from public.transcript_segments where meeting_id = v_m;
  if n <> 0 then raise exception 'Fabio viu a transcrição da Elisa'; end if;
  select count(*) into n from public.meeting_minutes where meeting_id = v_m;
  if n <> 0 then raise exception 'Fabio viu a ata da Elisa'; end if;
  begin
    perform public.request_analysis(v_m);
    raise exception 'Fabio pediu análise da conversa da Elisa';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.share_meeting(v_m, 'fabio@teste.local', 'editor');
    raise exception 'Fabio compartilhou consigo mesmo';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK: isolamento da transcrição e da ata';
end $$;

-- ---------------------------------------------------------------------------
-- Elisa: escrita direta bloqueada; identificação, histórico e desfazer
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated","email":"elisa@teste.local"}', true);
do $$
declare v_m uuid := (select v::uuid from t where k = 'meeting'); v_sp uuid; v_sp1 uuid; v_seg uuid; r jsonb; v_min uuid; n int;
begin
  begin
    update public.transcript_segments set text = 'x' where meeting_id = v_m;
    raise exception 'escrita direta em transcript_segments passou';
  exception when insufficient_privilege then null;
  end;

  select id into v_sp from public.meeting_speakers where meeting_id = v_m and label = 'Participante 2';
  select id into v_sp1 from public.meeting_speakers where meeting_id = v_m and label = 'Participante 1';
  r := public.identify_speaker(v_m, v_sp, 'voice', null, null, '{"name": "Mariana Silva", "company": "XYZ"}'::jsonb);
  if private.speaker_name(v_sp) <> 'Mariana Silva' then raise exception 'voz não foi identificada'; end if;
  if (select assignee_name from public.action_items where meeting_id = v_m) <> 'Mariana Silva' then
    raise exception 'responsável da tarefa não foi atualizado';
  end if;
  select id into v_min from public.meeting_minutes where meeting_id = v_m;
  if (select content_md from public.document_versions where minutes_id = v_min and version = 2) not like '%Mariana Silva%' then
    raise exception 'rascunho da ata não foi atualizado';
  end if;

  -- Desfazer volta o nome provisório (e cria nova versão do rascunho)
  perform public.undo_speaker_change((r ->> 'change_id')::bigint);
  if private.speaker_name(v_sp) <> 'Participante 2' then raise exception 'desfazer não funcionou'; end if;
  if (select assignee_name from public.action_items where meeting_id = v_m) <> 'Participante 2' then
    raise exception 'desfazer não restaurou a tarefa';
  end if;

  -- Corrigir só uma fala; dividir uma fala; desfazer a divisão
  select id into v_seg from public.transcript_segments where meeting_id = v_m and start_seconds = 15;
  perform public.identify_speaker(v_m, v_sp, 'segment', v_seg, null, '{"name": "Carlos"}'::jsonb);
  if private.speaker_name((select speaker_id from public.transcript_segments where id = v_seg)) <> 'Carlos' then
    raise exception 'correção de fala isolada falhou';
  end if;
  if private.speaker_name(v_sp) <> 'Participante 2' then raise exception 'fala isolada alterou a voz inteira'; end if;
  r := public.split_segment(v_seg, 15, v_sp1);
  select count(*) into n from public.transcript_segments where meeting_id = v_m;
  if n <> 5 then raise exception 'divisão não criou nova fala'; end if;
  perform public.undo_speaker_change((r ->> 'change_id')::bigint);
  select count(*) into n from public.transcript_segments where meeting_id = v_m;
  if n <> 4 or (select text from public.transcript_segments where id = v_seg) <> 'Mais uma coisa: o prazo é curto.' then
    raise exception 'desfazer a divisão falhou';
  end if;

  -- Aprovar preserva a ata: correção posterior só marca "para revisar"
  perform public.approve_minutes(v_min);
  select current_version into n from public.meeting_minutes where id = v_min;
  perform public.identify_speaker(v_m, v_sp1, 'voice', null, null, '{"name": "Eduardo"}'::jsonb);
  if (select current_version from public.meeting_minutes where id = v_min) <> n then raise exception 'ata aprovada foi alterada'; end if;
  if not (select needs_review from public.meeting_minutes where id = v_min) then raise exception 'ata aprovada não ficou para revisar'; end if;

  -- Editar depois de aprovar cria rascunho novo e mantém a aprovada
  perform public.save_minutes_version(v_min, '# Ata editada', 'teste');
  if (select status from public.meeting_minutes where id = v_min) <> 'draft' or (select approved_version from public.meeting_minutes where id = v_min) <> n then
    raise exception 'versão aprovada não foi preservada';
  end if;

  perform public.share_meeting(v_m, 'fabio@teste.local', 'viewer');
  insert into t values ('link', public.create_share_link(v_m, 7, true));
  raise notice 'OK: identificação por voz, por fala, divisão, desfazer, aprovação e versões';
end $$;

-- Fabio como leitor: vê, mas não altera
select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated","email":"fabio@teste.local"}', true);
do $$
declare v_m uuid := (select v::uuid from t where k = 'meeting'); n int; v_sp uuid;
begin
  select count(*) into n from public.transcript_segments where meeting_id = v_m;
  if n <> 4 then raise exception 'leitor não viu a transcrição compartilhada'; end if;
  select id into v_sp from public.meeting_speakers where meeting_id = v_m limit 1;
  begin
    perform public.identify_speaker(v_m, v_sp, 'voice', null, null, '{"name": "x"}'::jsonb);
    raise exception 'leitor conseguiu alterar participante';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.action_items (organization_id, meeting_id, created_by, title)
    select organization_id, v_m, '66666666-6666-6666-6666-666666666666', 'Tarefa do leitor'
    from public.meetings where id = v_m;
    raise exception 'leitor conseguiu inserir tarefa diretamente na conversa';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK: compartilhamento como leitor';
end $$;

-- Elisa promove a editor; depois revoga
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated","email":"elisa@teste.local"}', true);
select public.share_meeting((select v::uuid from t where k = 'meeting'), 'fabio@teste.local', 'editor');
select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated","email":"fabio@teste.local"}', true);
do $$
declare v_m uuid := (select v::uuid from t where k = 'meeting'); v_sp uuid;
begin
  select id into v_sp from public.meeting_speakers where meeting_id = v_m and merged_into is null limit 1;
  perform public.identify_speaker(v_m, v_sp, 'voice', null, null, '{"name": "Nome do Fabio"}'::jsonb);
  begin
    perform public.create_share_link(v_m, 7, false);
    raise exception 'editor convidado criou link (só o dono pode)';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK: compartilhamento como editor';
end $$;
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated","email":"elisa@teste.local"}', true);
select public.revoke_share(s.id) from public.meeting_shares s where s.meeting_id = (select v::uuid from t where k = 'meeting') and s.revoked_at is null;
select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated","email":"fabio@teste.local"}', true);
do $$
begin
  if exists (select 1 from public.transcript_segments where meeting_id = (select v::uuid from t where k = 'meeting')) then
    raise exception 'acesso continuou depois de revogado';
  end if;
  raise notice 'OK: revogação';
end $$;

-- Link público (sem login)
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare r jsonb;
begin
  r := public.get_shared_meeting((select v from t where k = 'link'));
  if r is null or r -> 'minutes' is null or jsonb_array_length(r -> 'transcript') <> 4 then raise exception 'link não abriu: %', r; end if;
  if r -> 'minutes' ->> 'approved' <> 'true' then raise exception 'link deveria mostrar a versão aprovada'; end if;
  if public.get_shared_meeting(repeat('0', 48)) is not null then raise exception 'token falso abriu'; end if;
  begin
    perform 1 from public.meeting_minutes;
    raise exception 'anônimo leu tabela diretamente';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK: link público só leitura';
end $$;

rollback;
