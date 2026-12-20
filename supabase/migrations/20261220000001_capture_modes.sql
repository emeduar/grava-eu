-- =============================================================================
-- Grava Eu — Modos de gravação (fase 1: Reunião e Ideias).
--
-- * meetings.mode diz o que a pessoa gravou. Reunião continua o padrão e
--   funciona igual. Novos modos (Diário, Livro, Música...) entram depois com
--   `alter type public.capture_mode add value`.
-- * set_meeting_mode troca o modo; se a transcrição já existe, pede a análise
--   de novo para gerar o resultado certo (ex.: lista de ideias).
-- * save_analysis passa a aceitar resultado sem ata (minutes_md nulo), usado
--   pelo modo Ideias. Para reuniões nada muda.
-- =============================================================================

create type public.capture_mode as enum ('meeting', 'ideas');

alter table public.meetings
  add column mode public.capture_mode not null default 'meeting';

create or replace function public.set_meeting_mode(p_meeting uuid, p_mode public.capture_mode)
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
  select * into v_m from public.meetings where id = p_meeting and deleted_at is null;
  if v_m.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_m.mode = p_mode then
    return null;
  end if;
  update public.meetings set mode = p_mode where id = p_meeting;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  values (v_m.organization_id, (select auth.uid()), 'meeting.mode_changed', 'meeting', p_meeting,
          jsonb_build_object('from', v_m.mode, 'to', p_mode));
  -- Já transcrita: gera o resultado do novo modo. Ainda sem transcrição: a
  -- análise vai rodar sozinha depois e já vai ler o modo novo.
  if exists (select 1 from public.transcripts where meeting_id = p_meeting and is_current)
     and not exists (select 1 from public.processing_jobs
                     where meeting_id = p_meeting and kind in ('transcribe', 'summarize') and status in ('queued', 'running')) then
    v_job := public.request_analysis(p_meeting, null);
  end if;
  return v_job;
end;
$$;

revoke all on function public.set_meeting_mode from public, anon;
grant execute on function public.set_meeting_mode to authenticated;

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

  -- Ata: sempre um novo rascunho; a versão aprovada continua guardada.
  -- Modo Ideias (minutes_md nulo): não gera ata nem consome número de ata.
  select * into v_min from public.meeting_minutes where meeting_id = v_job.meeting_id;
  if p_payload ->> 'minutes_md' is null then
    null;
  elsif v_min.id is null then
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

revoke all on function public.save_analysis from public, anon, authenticated;
grant execute on function public.save_analysis to service_role;
