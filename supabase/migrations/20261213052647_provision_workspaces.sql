-- Keep organization membership distinct from access to individual workspaces.
insert into public.workspaces(organization_id,key)
select o.id,'workspace-' || n from public.organizations o cross join generate_series(1,7) n
on conflict (organization_id,key) do nothing;

insert into public.profiles(id)
select distinct user_id from public.organization_memberships on conflict do nothing;

insert into public.workspace_members(workspace_id,organization_id,user_id,role_key)
select w.id,w.organization_id,m.user_id,'admin'
from public.workspaces w
join public.organization_memberships m using (organization_id)
join public.user_roles r on r.user_id=m.user_id
where m.role='admin' and r.role='super_admin'
on conflict do nothing;

create function public.admin_workspace_access(tenant uuid)
returns table(subject uuid, workspace_key text, assigned_role text)
language plpgsql security definer set search_path='' as $$
begin
  perform nexopsflow_private.require_admin(tenant);
  return query select m.user_id,w.key,m.role_key
    from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
    where m.organization_id= tenant;
end $$;

create function public.assign_workspace(tenant uuid, subject uuid, workspace_key text,
  expected_role text, next_role text) returns void
language plpgsql security definer set search_path='' as $$
declare
  workspace uuid;
  previous text;
begin
  perform nexopsflow_private.require_admin(tenant);
  if subject=auth.uid() or exists(select from public.user_roles where user_id=subject)
    then raise exception 'Protected account'; end if;
  perform 1 from public.organization_memberships where organization_id=tenant and user_id=subject for update;
  if not found then raise exception 'Membership required'; end if;
  insert into public.workspaces(organization_id,key) values(tenant,workspace_key)
    on conflict (organization_id,key) do nothing;
  select id into strict workspace from public.workspaces where organization_id=tenant and key=workspace_key;
  select role_key into previous from public.workspace_members where workspace_id=workspace and user_id=subject;
  if previous is distinct from expected_role or previous is not distinct from next_role
    then raise exception 'Refresh the membership list'; end if;
  insert into public.profiles(id) values(subject),(auth.uid()) on conflict do nothing;
  if next_role is null then
    delete from public.workspace_members where workspace_id=workspace and user_id=subject;
  else
    insert into public.workspace_members(workspace_id,organization_id,user_id,role_key)
    values(workspace,tenant,subject,next_role)
    on conflict(workspace_id,user_id) do update set role_key=excluded.role_key;
  end if;
  insert into public.activity_logs(workspace_id,actor_id,record_id,event_type)
    values(workspace,auth.uid(),subject,'workspace.access.'||coalesce(next_role,'removed'));
end $$;
revoke execute on function public.admin_workspace_access(uuid), public.assign_workspace(uuid,uuid,text,text,text)
  from public,anon,authenticated;
grant execute on function public.admin_workspace_access(uuid), public.assign_workspace(uuid,uuid,text,text,text)
  to authenticated;
