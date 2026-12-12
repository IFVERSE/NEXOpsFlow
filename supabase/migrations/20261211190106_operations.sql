-- Supabase foundation for authenticated organization-scoped execution records.
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0)
);

create table public.organization_memberships (
  organization_id uuid not null references public.organizations(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('member', 'operator', 'reviewer', 'admin')),
  primary key (organization_id, user_id)
);

create index organization_memberships_user_idx on public.organization_memberships(user_id);

create table public.operational_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  requested_by uuid not null references auth.users(id),
  submission_id uuid not null,
  title text not null check (length(trim(title)) between 1 and 120),
  description text not null check (length(trim(description)) between 1 and 4000),
  priority text not null check (priority in ('low', 'normal', 'high', 'urgent')),
  created_at timestamptz not null default now(),
  unique (organization_id, requested_by, submission_id)
);

create index operational_requests_org_created_idx
  on public.operational_requests(organization_id, created_at desc);

create table public.workflow_runs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.operational_requests(id),
  workflow_id text not null,
  status text not null check (status in ('queued', 'running', 'succeeded', 'failed')),
  created_at timestamptz not null default now()
);

create index workflow_runs_request_idx on public.workflow_runs(request_id);

create table public.tool_runs (
  run_id uuid not null references public.workflow_runs(id),
  position integer not null check (position >= 0),
  tool_id text not null,
  status text not null check (status in ('pending', 'running', 'succeeded', 'failed', 'skipped')),
  primary key (run_id, position)
);

create table public.execution_deliverables (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.workflow_runs(id),
  title text not null,
  content text not null
);

create index execution_deliverables_run_idx on public.execution_deliverables(run_id);

create table public.execution_events (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.operational_requests(id),
  actor_id uuid references auth.users(id),
  event_type text not null,
  occurred_at timestamptz not null default now()
);

create index execution_events_request_idx on public.execution_events(request_id, id);

alter table public.organizations enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.operational_requests enable row level security;
alter table public.workflow_runs enable row level security;
alter table public.tool_runs enable row level security;
alter table public.execution_deliverables enable row level security;
alter table public.execution_events enable row level security;

revoke all on public.organizations, public.organization_memberships, public.operational_requests,
  public.workflow_runs, public.tool_runs, public.execution_deliverables, public.execution_events
  from public, anon, authenticated;
grant select on public.organizations, public.organization_memberships, public.operational_requests,
  public.workflow_runs, public.tool_runs, public.execution_deliverables, public.execution_events
  to authenticated;

create policy membership_self on public.organization_memberships for select to authenticated
  using (user_id = (select auth.uid()));

create policy organization_member on public.organizations for select to authenticated
  using (exists (select 1 from public.organization_memberships m where m.organization_id = organizations.id));

create policy request_visibility on public.operational_requests for select to authenticated
  using (exists (
    select 1 from public.organization_memberships m
    where m.organization_id = operational_requests.organization_id
      and (operational_requests.requested_by = (select auth.uid()) or m.role in ('operator', 'reviewer', 'admin'))
  ));

create policy workflow_visible_request on public.workflow_runs for select to authenticated
  using (exists (select 1 from public.operational_requests r where r.id = workflow_runs.request_id));

create policy tools_visible_workflow on public.tool_runs for select to authenticated
  using (exists (select 1 from public.workflow_runs w where w.id = tool_runs.run_id));

create policy deliverable_visible_workflow on public.execution_deliverables for select to authenticated
  using (exists (select 1 from public.workflow_runs w where w.id = execution_deliverables.run_id));

create policy events_visible_request on public.execution_events for select to authenticated
  using (exists (select 1 from public.operational_requests r where r.id = execution_events.request_id));
