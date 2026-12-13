create table public.studio_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  workspace_key text not null check (workspace_key in ('research', 'content', 'social', 'marketing', 'email', 'data', 'engineering')),
  title text not null check (length(trim(title)) between 1 and 150),
  description text not null default '' check (length(description) <= 4000),
  status text not null default 'To do' check (status in ('To do', 'In progress', 'In review', 'Approved')),
  due_date date,
  draft text not null default '' check (length(draft) <= 20000),
  version integer not null default 0 check (version >= 0),
  created_by uuid not null references auth.users(id),
  submitted_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index studio_tasks_org_created_idx on public.studio_tasks(organization_id, created_at desc);

create table public.studio_history (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.studio_tasks(id) on delete cascade,
  actor_id uuid references auth.users(id),
  label text not null,
  note text not null default '',
  content text,
  occurred_at timestamptz not null default now()
);

create index studio_history_task_idx on public.studio_history(task_id, id);

alter table public.studio_tasks enable row level security;
alter table public.studio_history enable row level security;

revoke all on public.studio_tasks, public.studio_history from public, anon, authenticated;
grant select on public.studio_tasks, public.studio_history to authenticated;

create policy studio_tasks_member_read on public.studio_tasks for select to authenticated
  using (exists (
    select 1 from public.organization_memberships m
    where m.organization_id = studio_tasks.organization_id and m.user_id = (select auth.uid())
  ));

create policy studio_history_visible_task on public.studio_history for select to authenticated
  using (exists (select 1 from public.studio_tasks t where t.id = studio_history.task_id));

create function public.studio_create_task(
  p_organization_id uuid,
  p_workspace_key text,
  p_title text,
  p_description text,
  p_due_date date
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  created_id uuid;
begin
  if actor is null or not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_organization_id and m.user_id = actor
  ) then
    raise insufficient_privilege using message = 'Organization membership required.';
  end if;

  insert into public.studio_tasks (organization_id, workspace_key, title, description, due_date, created_by)
    values (p_organization_id, p_workspace_key, btrim(p_title), btrim(coalesce(p_description, '')), p_due_date, actor)
    returning id into created_id;
  insert into public.studio_history (task_id, actor_id, label) values (created_id, actor, 'Created');
  return created_id;
end;
$$;

create function public.studio_save_task_draft(p_task_id uuid, p_draft text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  task_row public.studio_tasks%rowtype;
  member_role text;
begin
  select * into task_row from public.studio_tasks where id = p_task_id for update;
  if not found then
    raise no_data_found using message = 'Task not found.';
  end if;
  select m.role into member_role from public.organization_memberships m
    where m.organization_id = task_row.organization_id and m.user_id = actor for share;
  if actor is null or member_role is null
     or task_row.created_by <> actor then
    raise insufficient_privilege using message = 'You cannot edit this task.';
  end if;
  if task_row.status not in ('To do', 'In progress') then
    raise exception 'Task is not open for editing.' using errcode = 'P0001';
  end if;

  update public.studio_tasks
    set draft = coalesce(p_draft, ''),
        status = case when task_row.status = 'To do' and btrim(coalesce(p_draft, '')) <> '' then 'In progress' else task_row.status end,
        updated_at = now()
    where id = p_task_id;
end;
$$;

create function public.studio_submit_task(p_task_id uuid, p_draft text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  task_row public.studio_tasks%rowtype;
  member_role text;
  next_version integer;
begin
  select * into task_row from public.studio_tasks where id = p_task_id for update;
  if not found then
    raise no_data_found using message = 'Task not found.';
  end if;
  select m.role into member_role from public.organization_memberships m
    where m.organization_id = task_row.organization_id and m.user_id = actor for share;
  if actor is null or member_role is null
     or task_row.created_by <> actor then
    raise insufficient_privilege using message = 'You cannot submit this task.';
  end if;
  if task_row.status not in ('To do', 'In progress') then
    raise exception 'Task is not open for submission.' using errcode = 'P0001';
  end if;
  if btrim(coalesce(p_draft, '')) = '' then
    raise exception 'A deliverable is required.' using errcode = 'P0001';
  end if;

  next_version := task_row.version + 1;
  update public.studio_tasks
    set draft = p_draft, version = next_version, status = 'In review',
        submitted_at = now(), completed_at = null, updated_at = now()
    where id = p_task_id;
  insert into public.studio_history (task_id, actor_id, label, content)
    values (p_task_id, actor, 'v' || next_version || ' submitted', p_draft);
end;
$$;

create function public.studio_review_task(p_task_id uuid, p_decision text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  task_row public.studio_tasks%rowtype;
  member_role text;
  clean_note text := btrim(coalesce(p_note, ''));
begin
  if p_decision is null or length(p_note) > 2000 or p_decision not in ('approve', 'revise') then
    raise exception 'Unknown decision.' using errcode = 'P0001';
  end if;
  select * into task_row from public.studio_tasks where id = p_task_id for update;
  if not found then
    raise no_data_found using message = 'Task not found.';
  end if;
  select m.role into member_role from public.organization_memberships m
    where m.organization_id = task_row.organization_id and m.user_id = actor for share;
  if actor is null or member_role is null or task_row.created_by = actor or member_role not in ('reviewer', 'admin') then
    raise insufficient_privilege using message = 'Only reviewers can decide.';
  end if;
  if task_row.status <> 'In review' then
    raise exception 'Task is not awaiting approval.' using errcode = 'P0001';
  end if;
  if p_decision = 'revise' and clean_note = '' then
    raise exception 'A note is required when requesting changes.' using errcode = 'P0001';
  end if;

  if p_decision = 'approve' then
    update public.studio_tasks set status = 'Approved', completed_at = now(), updated_at = now() where id = p_task_id;
    insert into public.studio_history (task_id, actor_id, label, note) values (p_task_id, actor, 'Approved', clean_note);
  else
    update public.studio_tasks set status = 'In progress', completed_at = null, updated_at = now() where id = p_task_id;
    insert into public.studio_history (task_id, actor_id, label, note) values (p_task_id, actor, 'Revision requested', clean_note);
  end if;
end;
$$;

revoke execute on function public.studio_create_task(uuid, text, text, text, date) from public, anon, authenticated;
revoke execute on function public.studio_save_task_draft(uuid, text) from public, anon, authenticated;
revoke execute on function public.studio_submit_task(uuid, text) from public, anon, authenticated;
revoke execute on function public.studio_review_task(uuid, text, text) from public, anon, authenticated;
grant execute on function public.studio_create_task(uuid, text, text, text, date) to authenticated;
grant execute on function public.studio_save_task_draft(uuid, text) to authenticated;
grant execute on function public.studio_submit_task(uuid, text) to authenticated;
grant execute on function public.studio_review_task(uuid, text, text) to authenticated;
