-- Keep a dedicated Render login separate from other consumers of the worker role.
-- Its password is provisioned through the secret manager, never in a migration.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'nexops_render_worker') then
    create role nexops_render_worker nologin;
  end if;
end
$$;

grant nexops_worker to nexops_render_worker;
