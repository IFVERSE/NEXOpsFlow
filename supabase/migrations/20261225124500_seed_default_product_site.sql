-- Seed the canonical Examtice asset into the existing Engineering workspace if missing.
-- This only creates an unverified record with a fresh challenge; it does not grant ownership.
do $$
declare
  space uuid;
  administrator uuid;
begin
  select w.id, wm.user_id into space, administrator
  from public.organizations o
  join public.workspaces w on w.organization_id=o.id and w.key='workspace-7'
  join public.workspace_members wm on wm.workspace_id=w.id and wm.role_key='admin'
  where lower(o.name)='examtice'
  order by wm.user_id
  limit 1;

  if space is not null then
    insert into public.website_assets(workspace_id,domain,created_by)
    values(space,'www.examtice.com',administrator)
    on conflict(workspace_id,domain) do nothing;
  end if;
end $$;
