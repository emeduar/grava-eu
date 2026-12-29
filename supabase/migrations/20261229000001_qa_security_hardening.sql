-- Hardening prompted by the QA report: prevent direct membership escalation,
-- cross-share task inserts, profile organization switching, hard deletes, and
-- arbitrary audit event names from authenticated clients.

-- Membership creation must go through a trusted invite/onboarding flow.
drop policy if exists "members_insert_admins" on public.organization_members;
revoke insert on public.organization_members from authenticated;

-- A user's default organization is assigned by trusted onboarding/admin code.
create or replace function private.protect_profile_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.role()) = 'authenticated' then
    new.is_platform_admin := old.is_platform_admin;
    new.email := old.email;
    new.default_organization_id := old.default_organization_id;
  end if;
  return new;
end;
$$;

-- Readers may not insert tasks directly into shared meetings. Keep standalone
-- task creation for organization members and require edit access for a meeting.
drop policy if exists "tasks_insert_own" on public.action_items;
create policy "tasks_insert_own" on public.action_items
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      (
        meeting_id is null
        and private.has_org_role(organization_id, array['admin', 'manager', 'member']::public.org_role[])
      )
      or (
        meeting_id is not null
        and private.can_edit_meeting(meeting_id)
        and organization_id = (select m.organization_id from public.meetings m where m.id = meeting_id)
      )
    )
  );

-- Application deletion is soft-delete/purge via the controlled RPC.
revoke delete on public.meetings from authenticated;

-- The client can log only application-defined actions. Unknown action names
-- cannot be injected into the audit trail.
create or replace function public.log_event(
  p_action text,
  p_organization_id uuid default null,
  p_entity_type text default null,
  p_entity_id uuid default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated';
  end if;
  if p_action is null or p_action not in (
    'meeting.renamed', 'meeting.favorited', 'meeting.archived', 'meeting.moved',
    'meeting.tags_changed', 'meeting.trashed', 'meeting.restored', 'meeting.link_revoked',
    'location.removed', 'recording.discarded', 'segment.edited', 'segment.split',
    'speaker.identified', 'speaker.reassigned', 'speakers.merged', 'speaker_change.undone',
    'minutes.version_restored', 'minutes.settings_updated',
    'task.created', 'task.updated', 'task.deleted',
    'folder.created', 'folder.renamed', 'folder.deleted', 'tag.created', 'tag.deleted',
    'onboarding.completed', 'profile.updated', 'api.request', 'mcp.tool', 'realtime.token_issued'
  ) then
    raise exception 'audit action is not allowed' using errcode = '22023';
  end if;
  if p_organization_id is not null and not private.is_org_member(p_organization_id) then
    raise exception 'not a member of organization';
  end if;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, metadata)
  values (p_organization_id, (select auth.uid()), p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb));
end;
$$;
revoke all on function public.log_event(text, uuid, text, uuid, jsonb) from public, anon;
grant execute on function public.log_event(text, uuid, text, uuid, jsonb) to authenticated;
