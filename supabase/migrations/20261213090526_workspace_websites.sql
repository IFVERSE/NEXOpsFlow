-- Reuse the existing organization, workspace template and membership graph.
alter table public.workspaces add column display_name text
  check (length(btrim(display_name)) between 1 and 80);

create table nexopsflow_private.workspace_creations (
  actor uuid not null references auth.users on delete cascade,
  submission uuid not null,
  workspace uuid not null references public.workspaces on delete cascade,
  primary key(actor,submission)
);
revoke all on nexopsflow_private.workspace_creations from public,anon,authenticated;

create function public.create_owned_workspace(submission uuid, organization_name text,
  workspace_name text, template text, tenant uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); created uuid; org uuid:=tenant;
begin
  if actor_id is null or not exists(select from auth.users u where u.id=actor_id
    and u.email_confirmed_at is not null) then raise insufficient_privilege; end if;
  if submission is null or template is null or template !~ '^workspace-[1-7]$'
    or length(btrim(coalesce(workspace_name,''))) not between 1 and 80
    or (org is null and length(btrim(coalesce(organization_name,''))) not between 1 and 80)
    then raise exception 'Invalid workspace'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor_id::text,0));
  select workspace into created from nexopsflow_private.workspace_creations c
    where c.actor=actor_id and c.submission=$1;
  if found then
    if not exists(select from public.workspace_members m where m.workspace_id=created and m.user_id=actor_id)
      then raise insufficient_privilege; end if;
    return created;
  end if;
  if org is null then
    insert into public.organizations(name) values(btrim(organization_name)) returning id into org;
    insert into public.organization_memberships(organization_id,user_id,role) values(org,actor_id,'admin');
  else
    perform 1 from public.organization_memberships where organization_id=org and user_id=actor_id
      and role='admin' for update;
    if not found then raise insufficient_privilege; end if;
  end if;
  insert into public.profiles(id) values(actor_id) on conflict do nothing;
  insert into public.workspaces(organization_id,key,display_name) values(org,template,btrim(workspace_name))
    returning id into created;
  insert into public.workspace_members(workspace_id,organization_id,user_id,role_key)
    values(created,org,actor_id,'admin');
  insert into nexopsflow_private.workspace_creations values(actor_id,submission,created);
  return created;
end $$;
revoke all on function public.create_owned_workspace(uuid,text,text,text,uuid) from public,anon;
grant execute on function public.create_owned_workspace(uuid,text,text,text,uuid) to authenticated;

create table public.website_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  domain text not null check (length(domain)<=240 and
    domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
    and domain !~ '\.(local|localhost|internal|test|invalid|example|onion|arpa)$'),
  created_by uuid not null default auth.uid() references auth.users,
  created_at timestamptz not null default now(),
  challenge uuid not null default gen_random_uuid(),
  verified_at timestamptz,
  verified_until timestamptz,
  last_attempt timestamptz,
  unique(workspace_id,domain),
  check ((verified_at is null and verified_until is null) or
    (verified_at is not null and verified_until is not null and verified_until>verified_at))
);
alter table public.website_assets enable row level security;
revoke all on public.website_assets from public,anon,authenticated,service_role;
grant select on public.website_assets to authenticated,service_role;
grant insert(workspace_id,domain) on public.website_assets to authenticated;
grant update(verified_at,verified_until,last_attempt,challenge) on public.website_assets to service_role;
create policy assigned_websites on public.website_assets for select to authenticated using (
  exists(select from public.workspace_members m where m.workspace_id=website_assets.workspace_id
    and m.user_id=(select auth.uid()))
);
create policy admin_registers_site on public.website_assets for insert to authenticated with check (
  created_by=(select auth.uid()) and exists(select from public.workspace_members m
    where m.workspace_id=website_assets.workspace_id and m.user_id=(select auth.uid()) and m.role_key='admin')
);

-- The verifier reserves a check before DNS and commits only the challenge it actually saw.
create function public.verify_website_step(actor uuid, space uuid, asset uuid, proof uuid default null)
returns table(hostname text,nonce uuid) language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.workspace_members where workspace_id=space and user_id=actor
    and role_key='admin' for update;
  if not found then raise insufficient_privilege; end if;
  if proof is null then
    return query update public.website_assets a set last_attempt=now()
      where a.id=asset and a.workspace_id=space and (a.last_attempt is null or a.last_attempt<=now()-interval '30 seconds')
      returning a.domain,a.challenge;
  else
    return query update public.website_assets a set verified_at=now(),verified_until=now()+interval '30 days',
      challenge=gen_random_uuid()
      where a.id=asset and a.workspace_id=space and a.challenge=proof and a.last_attempt>now()-interval '30 seconds'
      returning a.domain,a.challenge;
  end if;
end $$;
revoke all on function public.verify_website_step(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.verify_website_step(uuid,uuid,uuid,uuid) to service_role;

-- Older organization jobs must also be backed by ownership in an assigned workspace.
create policy owned_job_target on public.jobs as restrictive for insert to authenticated with check (
  exists(select from public.website_assets a join public.workspace_members m on m.workspace_id=a.workspace_id
    where m.user_id=(select auth.uid()) and m.organization_id=jobs.organization_id
      and jobs.target_url='https://'||a.domain||'/' and a.verified_until>now())
);
create or replace function public.claim_seo(tenant uuid, publishing boolean)
returns setof public.jobs language plpgsql set search_path='' as $$
begin
  update public.jobs set status='failed',logs='Worker timed out. Check repository before retrying.'
    where organization_id=tenant and status in ('processing','pushing') and claimed_at<now()-interval '30 minutes';
  return query update public.jobs set claimed_at=now(),
    status=case status when 'pending' then 'processing' else 'pushing' end
  where id=(select j.id from public.jobs j where j.organization_id=tenant
    and exists(select from public.website_assets a join public.workspace_members m on m.workspace_id=a.workspace_id
      where m.user_id=j.owner_id and m.organization_id=j.organization_id and a.verified_until>now()
        and j.target_url='https://'||a.domain||'/')
    and (j.status='pending' or (publishing and j.status='approved_for_push' and exists (
      select from public.user_roles where user_id=j.approved_by and role='super_admin')))
    order by j.created_at limit 1 for update skip locked) returning *;
end $$;

-- Hosted jobs may carry either an organization id (legacy queue) or workspace id.
create function public.verified_website_host(tenant_scope uuid, hostname text)
returns text language sql stable security definer set search_path='' as $$
  select a.domain from public.website_assets a
    join public.workspaces w on w.id=a.workspace_id
  where (w.id=tenant_scope or w.organization_id=tenant_scope)
    and a.domain=hostname and a.verified_until>now()
  order by a.verified_until desc limit 1
$$;
revoke all on function public.verified_website_host(uuid,text) from public,anon,authenticated;
grant execute on function public.verified_website_host(uuid,text) to service_role;
