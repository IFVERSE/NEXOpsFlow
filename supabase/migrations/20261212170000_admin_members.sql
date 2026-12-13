create table public.member_changes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  actor_id uuid not null,
  subject_id uuid not null,
  previous_role text,
  new_role text,
  created_at timestamptz not null default now()
);
create index member_changes_recent on public.member_changes(organization_id, created_at desc);
alter table public.member_changes enable row level security;
revoke all on public.member_changes from public, anon, authenticated;

create function nexopsflow_private.require_admin(tenant uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select from public.user_roles elevated
    join public.organization_memberships membership using (user_id)
    where elevated.user_id = auth.uid() and elevated.role = 'super_admin'
      and membership.organization_id = tenant and membership.role = 'admin'
  ) then raise exception 'Access denied'; end if;
end $$;
revoke all on function nexopsflow_private.require_admin(uuid) from public, anon, authenticated;

create function public.admin_directory(tenant uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform nexopsflow_private.require_admin(tenant);
  return jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', account.id, 'email', account.email, 'role', membership.role,
        'protected', elevated.user_id is not null, 'last_login', account.last_sign_in_at
      ) order by account.email)
      from public.organization_memberships membership
      join auth.users account on account.id = membership.user_id
      left join public.user_roles elevated on elevated.user_id = membership.user_id
      where membership.organization_id = tenant
    ), '[]'::jsonb),
    'changes', coalesce((
      select jsonb_agg(recent order by recent.created_at desc) from (
        select change.id, change.created_at, change.previous_role, change.new_role,
          coalesce(actor.email, change.actor_id::text) as actor,
          coalesce(subject.email, change.subject_id::text) as subject
        from public.member_changes change
        left join auth.users actor on actor.id = change.actor_id
        left join auth.users subject on subject.id = change.subject_id
        where change.organization_id = tenant order by change.created_at desc limit 30
      ) recent
    ), '[]'::jsonb)
  );
end $$;

create function public.admin_set_member(tenant uuid, account_email text, expected_role text, next_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  subject uuid;
  current_role_name text;
begin
  perform nexopsflow_private.require_admin(tenant);
  select id into strict subject from auth.users
    where lower(email) = lower(trim(account_email)) and email_confirmed_at is not null for update;
  if subject = auth.uid() or exists (select from public.user_roles where user_id = subject) then
    raise exception 'Protected account';
  end if;
  select role into current_role_name from public.organization_memberships
    where organization_id = tenant and user_id = subject for update;
  if current_role_name is distinct from expected_role or current_role_name is not distinct from next_role then
    raise exception 'Refresh the directory';
  end if;
  if next_role is null then
    delete from public.organization_memberships where organization_id = tenant and user_id = subject;
  elsif current_role_name is null then
    insert into public.organization_memberships(organization_id,user_id,role) values(tenant,subject,next_role);
  else
    update public.organization_memberships set role = next_role where organization_id = tenant and user_id = subject;
  end if;
  insert into public.member_changes(organization_id,actor_id,subject_id,previous_role,new_role)
    values(tenant,auth.uid(),subject,current_role_name,next_role);
end $$;
revoke all on function public.admin_directory(uuid), public.admin_set_member(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.admin_directory(uuid), public.admin_set_member(uuid,text,text,text) to authenticated;
