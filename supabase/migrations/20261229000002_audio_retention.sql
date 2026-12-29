alter table public.recordings add column audio_deleted_at timestamptz;

create or replace function public.list_expired_recording_audio()
returns table(recording_id uuid, path text)
language sql
security definer
set search_path = ''
as $$
  select r.id, paths.path
  from public.recordings r
  join public.subscriptions s on s.organization_id = r.organization_id
  join public.plans p on p.id = s.plan_id
  cross join lateral unnest(array[r.storage_path, r.audio_path]) as paths(path)
  where p.audio_retention_days is not null
    and r.audio_deleted_at is null
    and r.deleted_at is null
    and r.status not in ('uploading', 'failed')
    and coalesce(r.imported_at, r.created_at) + make_interval(days => p.audio_retention_days) <= now()
    and paths.path is not null;
$$;
revoke all on function public.list_expired_recording_audio() from public, anon, authenticated;
grant execute on function public.list_expired_recording_audio() to service_role;

create or replace function public.mark_expired_recording_audio_deleted(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_count integer;
begin
  update public.recordings
  set audio_deleted_at = now()
  where id = any(p_ids) and audio_deleted_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.mark_expired_recording_audio_deleted(uuid[]) from public, anon, authenticated;
grant execute on function public.mark_expired_recording_audio_deleted(uuid[]) to service_role;
