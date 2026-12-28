-- Associa nomes explícitos vindos de TXT/SRT/VTT/JSON a participantes. Rótulos genéricos continuam sem identidade.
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
  v_participant uuid;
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
      v_participant := null;
      if v_label <> '?' and v_label !~* '^(participante|participant|speaker|voz)([[:space:]]+[0-9]+)?$' and v_label !~* '^(nao identificado|não identificado|unknown)$' then
        select p.id into v_participant
        from public.participants p
        where p.organization_id = v_org and p.owner_id = v_uid and lower(trim(p.name)) = lower(trim(v_label))
        order by p.created_at
        limit 1;
        if v_participant is null then
          insert into public.participants (organization_id, owner_id, name)
          values (v_org, v_uid, left(trim(v_label), 120))
          returning id into v_participant;
        end if;
      end if;
      insert into public.meeting_speakers (organization_id, meeting_id, transcript_id, provider_label, label, color_index, participant_id)
      values (v_org, v_meeting, v_tr, v_label,
              case when v_label = '?' then 'Participante ' || v_n else v_label end,
              v_n - 1, v_participant)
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
