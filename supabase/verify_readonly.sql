-- Read-only catalog verification for the onboarding and Search Console migrations.
-- Every statement in this file is SELECT-only; it does not alter hosted data.

with target as (
  select p.oid, p.prosecdef, p.proconfig, p.proacl, p.proowner,
         pg_get_functiondef(p.oid) as definition
  from pg_proc p
  where p.oid = to_regprocedure('public.ensure_personal_workspace()')
)
select 'function public.ensure_personal_workspace()' as check_name,
       case when oid is null then 'MISSING' else 'PRESENT' end as result,
       coalesce(prosecdef::text, 'n/a') as security_definer,
       coalesce(proconfig::text, 'n/a') as function_settings
from (values (1)) as seed(n)
left join target on true
union all
select 'function body: confirmation check, advisory lock, personal workspace inserts',
       case when oid is null then 'MISSING'
            when position('email_confirmed_at' in lower(definition)) > 0
             and position('pg_advisory_xact_lock' in lower(definition)) > 0
             and position('my workspace' in lower(definition)) > 0
             and position('workspace_members' in lower(definition)) > 0
            then 'PRESENT' else 'PARTIAL' end,
       'n/a', 'n/a'
from (values (1)) as seed(n)
left join target on true
union all
select 'EXECUTE grant to authenticated',
       case when oid is null then 'MISSING'
            when has_function_privilege('authenticated', oid, 'EXECUTE') then 'PRESENT'
            else 'MISSING' end,
       'n/a', 'n/a'
from (values (1)) as seed(n)
left join target on true
union all
select 'EXECUTE not granted to anon',
       case when oid is null then 'MISSING'
            when not has_function_privilege('anon', oid, 'EXECUTE') then 'PRESENT'
            else 'PARTIAL' end,
       'n/a', 'n/a'
from (values (1)) as seed(n)
left join target on true
union all
select 'EXECUTE not granted to PUBLIC',
       case when oid is null then 'MISSING'
            when not exists (
              select 1
              from aclexplode(coalesce(proacl, acldefault('f', proowner))) acl
              where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
            ) then 'PRESENT' else 'PARTIAL' end,
       'n/a', 'n/a'
from (values (1)) as seed(n)
left join target on true
order by check_name;

-- These are pre-existing dependencies used by the function; the migration does
-- not create or alter them.
select dependency as check_name,
       case when to_regclass(dependency) is null then 'MISSING' else 'PRESENT' end as result
from (values
  ('auth.users'),
  ('public.organizations'),
  ('public.organization_memberships'),
  ('public.profiles'),
  ('public.workspaces'),
  ('public.workspace_members')
) as dependencies(dependency)
order by dependency;

-- Check whether the Search Console persistence migration's target tables already exist.
select expected.table_name as check_name,
       case when to_regclass('public.' || expected.table_name) is null then 'MISSING' else 'PRESENT' end as result
from (values ('analysis_runs'), ('analysis_exports')) as expected(table_name)
order by expected.table_name;

-- Show any already-existing policies with names used by that migration.
select schemaname, tablename, policyname, permissive, roles, cmd
from pg_policies
where schemaname = 'public'
  and policyname in (
    'analysis_runs_owner_read',
    'analysis_runs_super_admin_insert',
    'analysis_runs_super_admin_update',
    'analysis_runs_transition_guard',
    'analysis_exports_owner_read',
    'analysis_exports_super_admin_insert'
  )
order by tablename, policyname;
