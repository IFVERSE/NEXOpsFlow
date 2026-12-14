-- Give each confirmed account a usable default workspace. This is safe to run
-- repeatedly and also repairs accounts created before workspace provisioning.
create or replace function public.ensure_personal_workspace()
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid := auth.uid();
  org uuid;
  workspace uuid;
  label text;
begin
  if actor_id is null or not exists (
    select from auth.users u where u.id=actor_id and u.email_confirmed_at is not null
  ) then raise insufficient_privilege; end if;

  select m.organization_id into org
    from public.organization_memberships m
   where m.user_id=actor_id and m.role='admin'
     and exists(select from public.workspaces w where w.organization_id=m.organization_id)
   order by m.organization_id limit 1;
  if org is not null then
    select w.id into workspace from public.workspaces w
      join public.workspace_members wm on wm.workspace_id=w.id
     where w.organization_id=org and wm.user_id=actor_id order by w.key limit 1;
    if workspace is not null then return workspace; end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(actor_id::text,0));
  select m.organization_id into org from public.organization_memberships m
   where m.user_id=actor_id and m.role='admin'
   order by m.organization_id limit 1;
  if org is null then
    insert into public.organizations(name) values('My Workspace') returning id into org;
    insert into public.organization_memberships(organization_id,user_id,role)
      values(org,actor_id,'admin');
  end if;
  insert into public.profiles(id,display_name)
    select actor_id, nullif(left(btrim(coalesce(u.raw_user_meta_data->>'display_name','')),80),'')
      from auth.users u where u.id=actor_id on conflict(id) do nothing;
  insert into public.workspaces(organization_id,key,display_name)
    values(org,'workspace-7','My Workspace') on conflict(organization_id,key) do nothing;
  select id into strict workspace from public.workspaces
   where organization_id=org and key='workspace-7';
  insert into public.workspace_members(workspace_id,organization_id,user_id,role_key)
    values(workspace,org,actor_id,'admin') on conflict(workspace_id,user_id) do nothing;
  return workspace;
end $$;
revoke all on function public.ensure_personal_workspace() from public,anon;
grant execute on function public.ensure_personal_workspace() to authenticated;
