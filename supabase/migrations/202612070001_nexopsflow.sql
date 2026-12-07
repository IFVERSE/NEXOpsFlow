create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 60),
  template text not null check (template in ('examtice', 'edtech', 'software', 'agency'))
);

create table public.organization_members (
  org_id uuid not null references public.organizations on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('Admin', 'Supervisor', 'Contributor')),
  primary key (org_id, user_id)
);

create table public.workspaces (
  org_id uuid not null references public.organizations on delete cascade,
  id text not null check (char_length(id) between 1 and 80),
  name text not null check (char_length(trim(name)) between 2 and 70),
  description text not null check (char_length(trim(description)) between 1 and 180),
  primary key (org_id, id)
);
create unique index workspaces_unique_name on public.workspaces (org_id, lower(name));

create table public.workspace_members (
  org_id uuid not null,
  workspace_id text not null,
  user_id uuid not null,
  primary key (org_id, workspace_id, user_id),
  foreign key (org_id, workspace_id) references public.workspaces on delete cascade,
  foreign key (org_id, user_id) references public.organization_members on delete cascade
);

create table public.workflow_tasks (
  org_id uuid not null references public.organizations on delete cascade,
  id uuid not null default gen_random_uuid(),
  workspace text not null,
  title text not null check (char_length(trim(title)) between 3 and 100),
  stage text not null check (stage in ('Research','Validate','Create','Optimise','Implement','Publish','Promote','Measure','Improve')),
  due date,
  status text not null default 'Planned' check (status in ('Planned','In progress','In review','Revision requested','Approved')),
  review text not null default '',
  created_at timestamptz not null default now(),
  primary key (org_id, id),
  foreign key (org_id, workspace) references public.workspaces (org_id, id)
);

create table public.deliverable_versions (
  org_id uuid not null,
  task_id uuid not null,
  version integer not null,
  body text not null check (char_length(trim(body)) between 10 and 8000),
  created_at timestamptz not null default now(),
  created_by uuid not null,
  primary key (org_id, task_id, version),
  foreign key (org_id, task_id) references public.workflow_tasks on delete cascade
);

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workflow_tasks enable row level security;
alter table public.deliverable_versions enable row level security;

revoke all on public.organizations, public.organization_members, public.workspaces,
  public.workspace_members, public.workflow_tasks, public.deliverable_versions from anon, authenticated;
grant select on public.organizations, public.organization_members, public.workspaces,
  public.workspace_members, public.workflow_tasks, public.deliverable_versions to authenticated;
grant insert on public.workspaces to authenticated;
grant insert (org_id, workspace, title, stage, due) on public.workflow_tasks to authenticated;

create policy own_memberships on public.organization_members for select to authenticated using (user_id = (select auth.uid()));
create policy own_workspace_memberships on public.workspace_members for select to authenticated using (user_id = (select auth.uid()));
create policy org_read on public.organizations for select to authenticated using (
  exists (select from public.organization_members m where m.org_id = organizations.id)
);
create policy workspace_read on public.workspaces for select to authenticated using (
  exists (select from public.organization_members m where m.org_id = workspaces.org_id and m.role in ('Admin','Supervisor'))
  or exists (select from public.workspace_members m where m.org_id = workspaces.org_id and m.workspace_id = workspaces.id)
);
create policy workspace_create on public.workspaces for insert to authenticated with check (
  exists (select from public.organization_members m where m.org_id = workspaces.org_id and m.role = 'Admin')
);
create policy task_read on public.workflow_tasks for select to authenticated using (
  exists (select from public.workspaces w where w.org_id = workflow_tasks.org_id and w.id = workflow_tasks.workspace)
);
create policy task_create on public.workflow_tasks for insert to authenticated with check (
  exists (select from public.workspaces w where w.org_id = workflow_tasks.org_id and w.id = workflow_tasks.workspace)
);
create policy deliverable_read on public.deliverable_versions for select to authenticated using (
  exists (select from public.workflow_tasks t where t.org_id = deliverable_versions.org_id and t.id = deliverable_versions.task_id)
);

create function public.create_organization(org_name text, org_template text, initial_workspaces jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if jsonb_typeof(initial_workspaces) is distinct from 'array' then
    raise exception 'Expected a workspace array';
  end if;
  if jsonb_array_length(initial_workspaces) not between 1 and 30 then
    raise exception 'Provide 1–30 initial workspaces';
  end if;
  insert into public.organizations(name, template) values(trim(org_name), org_template) returning id into new_id;
  insert into public.organization_members(org_id, user_id, role) values(new_id, auth.uid(), 'Admin');
  insert into public.workspaces(org_id, id, name, description)
    select new_id, w.id, trim(w.name), trim(w.description)
    from jsonb_to_recordset(initial_workspaces) as w(id text, name text, description text);
  return new_id;
end;
$$;

create function public.transition_task(target_org uuid, target_task uuid, action text, details text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare actor_role text;
declare current_status text;
declare workspace_key text;
declare next_status text;
begin
  select role into actor_role from public.organization_members where org_id = target_org and user_id = auth.uid();
  if actor_role is null then raise exception 'Access denied' using errcode = '42501'; end if;
  select status, workspace into current_status, workspace_key from public.workflow_tasks where org_id = target_org and id = target_task for update;
  if not found then raise exception 'Task unavailable'; end if;
  if actor_role = 'Contributor' and not exists (
    select from public.workspace_members where org_id = target_org and workspace_id = workspace_key and user_id = auth.uid()
  ) then raise exception 'Access denied' using errcode = '42501'; end if;
  if action = 'start' and current_status = 'Planned' then
    next_status := 'In progress';
  elsif action = 'submit' and current_status in ('In progress', 'Revision requested') then
    insert into public.deliverable_versions(org_id, task_id, version, body, created_by)
      select target_org, target_task, coalesce(max(version), 0) + 1, trim(details), auth.uid()
      from public.deliverable_versions where org_id = target_org and task_id = target_task;
    next_status := 'In review';
  elsif action = 'approve' and current_status = 'In review' and actor_role in ('Admin','Supervisor') then
    next_status := 'Approved';
  elsif action = 'revise' and current_status = 'In review' and actor_role in ('Admin','Supervisor')
    and char_length(trim(details)) between 3 and 2000 then
    next_status := 'Revision requested';
  else
    raise exception 'Invalid workflow transition';
  end if;
  update public.workflow_tasks set status = next_status, review = case when action = 'revise' then trim(details) else '' end
    where org_id = target_org and id = target_task;
end;
$$;

revoke all on function public.create_organization(text,text,jsonb), public.transition_task(uuid,uuid,text,text) from public, anon;
grant execute on function public.create_organization(text,text,jsonb), public.transition_task(uuid,uuid,text,text) to authenticated;

create table public.research_requests (
  user_id uuid not null references auth.users on delete cascade,
  org_id uuid not null references public.organizations on delete cascade,
  requested_at timestamptz not null default now()
);
create index research_requests_user_window on public.research_requests(user_id, requested_at);
alter table public.research_requests enable row level security;
revoke all on public.research_requests from anon, authenticated;

create function public.reserve_research_request(target_org uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if not exists (select from public.organization_members where user_id = actor and org_id = target_org) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  if (select count(*) from public.research_requests where user_id = actor and requested_at > now() - interval '1 hour') >= 5 then
    return false;
  end if;
  delete from public.research_requests where user_id = actor and requested_at < now() - interval '1 day';
  insert into public.research_requests(user_id, org_id) values(actor, target_org);
  return true;
end;
$$;
revoke all on function public.reserve_research_request(uuid) from public, anon;
grant execute on function public.reserve_research_request(uuid) to authenticated;
