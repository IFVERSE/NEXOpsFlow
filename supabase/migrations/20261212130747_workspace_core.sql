-- Workspace records are scoped to existing Request Centre organizations.
create schema nexopsflow_private;
revoke all on schema nexopsflow_private from public, anon, authenticated;
grant usage on schema nexopsflow_private to authenticated;

create type public.deliverable_status as enum (
  'draft', 'submitted', 'in_review', 'changes_requested', 'approved', 'rejected'
);

create table public.profiles (
  id uuid primary key references auth.users(id),
  display_name text
);
create table public.roles (
  key text primary key check (key in ('member', 'reviewer', 'admin')),
  label text not null
);
insert into public.roles values ('member','Member'), ('reviewer','Reviewer'), ('admin','Administrator');

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  key text not null check (key ~ '^workspace-[1-7]$'),
  unique (organization_id, key),
  unique (id, organization_id)
);
create table public.workspace_members (
  workspace_id uuid not null,
  organization_id uuid not null,
  user_id uuid not null references public.profiles(id),
  role_key text not null references public.roles(key),
  primary key (workspace_id, user_id),
  foreign key (workspace_id, organization_id) references public.workspaces(id, organization_id) on delete cascade,
  foreign key (organization_id, user_id) references public.organization_memberships(organization_id, user_id) on delete cascade
);
create index workspace_members_user_org_idx on public.workspace_members(user_id, organization_id);
create index workspace_members_org_user_idx on public.workspace_members(organization_id, user_id);
create index workspace_members_role_idx on public.workspace_members(role_key);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  assigned_to uuid references public.profiles(id),
  title text not null check (length(btrim(title)) between 1 and 120),
  description text,
  status text not null default 'open' check (status in ('open','in_progress','completed')),
  priority smallint not null default 1 check (priority between 0 and 3),
  due_at timestamptz,
  completed_at timestamptz
);
create index tasks_workspace_assigned_priority_idx on public.tasks(workspace_id, assigned_to, priority desc, due_at, id);
create index tasks_assignee_idx on public.tasks(assigned_to);

create table public.deliverables (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  submitted_by uuid not null references public.profiles(id),
  title text not null check (length(btrim(title)) between 1 and 120),
  body text not null check (length(btrim(body)) between 1 and 8000),
  status public.deliverable_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index deliverables_workspace_created_idx on public.deliverables(workspace_id, created_at desc, id);
create index deliverables_workspace_status_idx on public.deliverables(workspace_id, status, created_at desc);
create index deliverables_submitter_idx on public.deliverables(submitted_by);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  deliverable_id uuid not null references public.deliverables(id),
  reviewer_id uuid not null references public.profiles(id),
  decision public.deliverable_status not null check (decision in ('approved','rejected','changes_requested')),
  comment text check (length(comment) <= 2000),
  decided_at timestamptz not null default now()
);
create index approvals_deliverable_decided_idx on public.approvals(deliverable_id, decided_at desc);
create index approvals_reviewer_idx on public.approvals(reviewer_id);

create table public.validation_results (
  id uuid primary key default gen_random_uuid(),
  deliverable_id uuid not null references public.deliverables(id),
  status text not null check (status in ('pending','passed','failed')),
  summary text,
  checked_at timestamptz not null default now()
);
create index validation_results_deliverable_idx on public.validation_results(deliverable_id);

create table public.activity_logs (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id),
  actor_id uuid not null references public.profiles(id),
  record_id uuid not null,
  event_type text not null,
  occurred_at timestamptz not null default now()
);
create index activity_logs_workspace_occurred_idx on public.activity_logs(workspace_id, occurred_at desc);
create index activity_logs_actor_idx on public.activity_logs(actor_id);

-- Integration metadata only. Credentials are outside this table.
create table public.integrations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  provider text not null,
  enabled boolean not null default false,
  unique (workspace_id, provider)
);

alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.tasks enable row level security;
alter table public.deliverables enable row level security;
alter table public.approvals enable row level security;
alter table public.validation_results enable row level security;
alter table public.activity_logs enable row level security;
alter table public.integrations enable row level security;

revoke all on public.profiles, public.roles, public.workspaces, public.workspace_members, public.tasks,
  public.deliverables, public.approvals, public.validation_results, public.activity_logs, public.integrations
  from public, anon, authenticated;
grant select on public.profiles, public.roles, public.workspaces, public.workspace_members, public.tasks,
  public.deliverables, public.approvals, public.validation_results, public.activity_logs, public.integrations
  to authenticated;

create policy profiles_self on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy workspace_members_self on public.workspace_members for select to authenticated using (user_id = (select auth.uid()));
create policy roles_assigned on public.roles for select to authenticated using (
  exists (select 1 from public.workspace_members member where member.role_key = roles.key)
);
create policy workspaces_member on public.workspaces for select to authenticated using (
  exists (select 1 from public.workspace_members member where member.workspace_id = workspaces.id)
);
create policy tasks_member on public.tasks for select to authenticated using (
  exists (select 1 from public.workspace_members member where member.workspace_id = tasks.workspace_id)
);
create policy deliverables_member on public.deliverables for select to authenticated using (
  exists (select 1 from public.workspace_members member where member.workspace_id = deliverables.workspace_id)
);
create policy approvals_visible_deliverable on public.approvals for select to authenticated using (
  exists (select 1 from public.deliverables item where item.id = approvals.deliverable_id)
);
create policy validations_visible_deliverable on public.validation_results for select to authenticated using (
  exists (select 1 from public.deliverables item where item.id = validation_results.deliverable_id)
);
create policy activity_workspace_admin on public.activity_logs for select to authenticated using (
  exists (
    select 1 from public.workspace_members member
    join public.organization_memberships org on org.organization_id = member.organization_id and org.user_id = member.user_id
    where member.workspace_id = activity_logs.workspace_id and member.role_key = 'admin' and org.role = 'admin'
  )
);
create policy integrations_workspace_admin on public.integrations for select to authenticated using (
  exists (
    select 1 from public.workspace_members member
    join public.organization_memberships org on org.organization_id = member.organization_id and org.user_id = member.user_id
    where member.workspace_id = integrations.workspace_id and member.role_key = 'admin' and org.role = 'admin'
  )
);

-- ASSUMPTION: A single assigned reviewer or workspace administrator may decide per review cycle.
-- The submitting author cannot review their own item. Writes and audit events are atomic.
create function nexopsflow_private.apply_workspace_action(
  p_workspace_id uuid, p_record_id uuid, p_action text,
  p_title text, p_body text, p_decision public.deliverable_status
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  item public.deliverables%rowtype;
  current_task public.tasks%rowtype;
  new_status public.deliverable_status;
  event_name text;
begin
  select role_key into actor_role from public.workspace_members
    where workspace_id = p_workspace_id and user_id = actor
    for share;
  if actor_role is null then raise insufficient_privilege using message = 'Workspace membership required.'; end if;
  if p_record_id is null then raise check_violation using message = 'Record ID is required.'; end if;

  if p_action = 'complete_task' then
    select * into current_task from public.tasks
      where id = p_record_id and workspace_id = p_workspace_id and assigned_to = actor for update;
    if not found then raise insufficient_privilege using message = 'Assigned task required.'; end if;
    if current_task.status = 'completed' then return p_record_id; end if;
    update public.tasks set status = 'completed', completed_at = now() where id = p_record_id;
    event_name := 'task.completed';

  elsif p_action in ('save_draft', 'submit') then
    p_title := btrim(p_title);
    p_body := btrim(p_body);
    if p_title is null or length(p_title) not between 1 and 120
      or p_body is null or length(p_body) not between 1 and 8000 then
      raise check_violation using message = 'A title and deliverable text are required.';
    end if;
    new_status := case when p_action = 'submit' then 'submitted'::public.deliverable_status else 'draft'::public.deliverable_status end;
    insert into public.deliverables (id, workspace_id, submitted_by, title, body, status)
      values (p_record_id, p_workspace_id, actor, p_title, p_body, new_status)
      on conflict (id) do nothing;
    if not found then
      select * into item from public.deliverables
        where id = p_record_id and workspace_id = p_workspace_id and submitted_by = actor for update;
      if not found then raise insufficient_privilege using message = 'Only the author may update this deliverable.'; end if;
      if item.status = new_status and item.title = p_title and item.body = p_body then return p_record_id; end if;
      if item.status = 'changes_requested' and new_status = 'draft' then new_status := 'changes_requested'; end if;
      if item.status not in ('draft', 'changes_requested') then
        raise check_violation using message = 'This deliverable can no longer be edited.';
      end if;
      update public.deliverables set title = p_title, body = p_body, status = new_status, updated_at = now()
        where id = p_record_id;
    end if;
    event_name := case when p_action = 'submit' then 'deliverable.submitted' else 'deliverable.draft_saved' end;

  elsif p_action in ('begin_review', 'decide') then
    if actor_role not in ('reviewer', 'admin') then
      raise insufficient_privilege using message = 'Reviewer permission is required.';
    end if;
    select * into item from public.deliverables where id = p_record_id and workspace_id = p_workspace_id for update;
    if not found or item.submitted_by = actor then
      raise insufficient_privilege using message = 'A deliverable from another author is required.';
    end if;
    if p_action = 'begin_review' and item.status = 'in_review' then return p_record_id; end if;
    if p_action = 'begin_review' and item.status = 'submitted' then
      new_status := 'in_review';
    elsif p_action = 'decide' and item.status = 'in_review' and p_decision in ('approved','rejected','changes_requested') then
      p_body := nullif(btrim(p_body), '');
      if (p_body is null and p_decision in ('rejected','changes_requested')) or length(p_body) > 2000 then
        raise check_violation using message = 'Enter a reason for this decision.';
      end if;
      new_status := p_decision;
      insert into public.approvals (deliverable_id, reviewer_id, decision, comment)
        values (p_record_id, actor, p_decision, p_body);
    else
      raise check_violation using message = 'This review has already changed.';
    end if;
    update public.deliverables set status = new_status, updated_at = now() where id = p_record_id;
    event_name := 'deliverable.' || new_status::text;
  else
    raise check_violation using message = 'Unknown workspace action.';
  end if;

  insert into public.activity_logs (workspace_id, actor_id, record_id, event_type)
    values (p_workspace_id, actor, p_record_id, event_name);
  return p_record_id;
end;
$$;

create function public.apply_workspace_action(
  p_workspace_id uuid, p_record_id uuid, p_action text,
  p_title text default null, p_body text default null, p_decision public.deliverable_status default null
) returns uuid language sql security invoker set search_path = '' as $$
  select nexopsflow_private.apply_workspace_action(p_workspace_id, p_record_id, p_action, p_title, p_body, p_decision);
$$;

revoke execute on function public.apply_workspace_action(uuid, uuid, text, text, text, public.deliverable_status) from public, anon, authenticated;
revoke execute on function nexopsflow_private.apply_workspace_action(uuid, uuid, text, text, text, public.deliverable_status) from public, anon, authenticated;
grant execute on function public.apply_workspace_action(uuid, uuid, text, text, text, public.deliverable_status) to authenticated;
grant execute on function nexopsflow_private.apply_workspace_action(uuid, uuid, text, text, text, public.deliverable_status) to authenticated;
