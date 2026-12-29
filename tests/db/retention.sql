-- Retenção de áudio: expira no plano gratuito e não expira em planos sem prazo.
begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('dddddddd-dddd-dddd-dddd-dddddddddddd', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'retention@teste.local', '{"full_name":"Retention"}', now(), now());

set local role service_role;
do $$
declare v_org uuid; v_meeting uuid; v_recording uuid := 'dddddddd-0000-0000-0000-000000000001'; v_count integer;
begin
  select default_organization_id into v_org from public.profiles where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  update public.subscriptions set plan_id = 'free' where organization_id = v_org;
  insert into public.meetings (organization_id, owner_id, title, status)
  values (v_org, 'dddddddd-dddd-dddd-dddd-dddddddddddd', 'Áudio que expirou', 'ready') returning id into v_meeting;
  insert into public.recordings (id, organization_id, owner_id, meeting_id, kind, status, storage_path, audio_path, mime_type, size_bytes, imported_at)
  values (v_recording, v_org, 'dddddddd-dddd-dddd-dddd-dddddddddddd', v_meeting, 'import', 'ready', 'expired/original.m4a', 'expired/processed.m4a', 'audio/mp4', 100, now() - interval '31 days');

  select count(*) into v_count from public.list_expired_recording_audio() where recording_id = v_recording;
  if v_count <> 2 then raise exception 'esperava dois caminhos de áudio vencidos, recebi %', v_count; end if;
  if public.mark_expired_recording_audio_deleted(array[v_recording]) <> 1 then raise exception 'marcação de áudio vencido falhou'; end if;
  if (select audio_deleted_at is null from public.recordings where id = v_recording) then raise exception 'áudio vencido não ficou marcado'; end if;
  if exists (select 1 from public.list_expired_recording_audio() where recording_id = v_recording) then raise exception 'áudio marcado voltou à fila'; end if;
  raise notice 'OK: expiração de áudio após 30 dias';
end $$;

rollback;
