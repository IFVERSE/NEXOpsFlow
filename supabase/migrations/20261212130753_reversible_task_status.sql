alter table public.tasks
  add column status_revision integer not null default 0,
  add column status_before_completion text check (status_before_completion in ('open', 'in_progress'));

alter table public.activity_logs add column mutation_id uuid;
create unique index activity_logs_actor_mutation_idx
  on public.activity_logs(actor_id, mutation_id) where mutation_id is not null;

create function nexopsflow_private.track_task_status()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.status_revision := old.status_revision + 1;
  new.status_before_completion := case when new.status = 'completed' then old.status end;
  return new;
end;
$$;

revoke all on function nexopsflow_private.track_task_status() from public, anon, authenticated;
create trigger track_task_status before update of status on public.tasks
  for each row when (old.status is distinct from new.status)
  execute function nexopsflow_private.track_task_status();

create function nexopsflow_private.toggle_workspace_task(
  p_workspace_id uuid, p_record_id uuid, p_expected_revision integer, p_mutation_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  task public.tasks%rowtype;
  previous public.activity_logs%rowtype;
  next_status text;
begin
  if p_mutation_id is null or p_expected_revision is null then
    raise check_violation using message = 'A mutation ID and task revision are required.';
  end if;
  perform 1 from public.workspace_members
    where workspace_id = p_workspace_id and user_id = actor for share;
  if not found then raise insufficient_privilege using message = 'Workspace membership required.'; end if;
  select * into task from public.tasks
    where id = p_record_id and workspace_id = p_workspace_id and assigned_to = actor for update;
  if not found then raise insufficient_privilege using message = 'Assigned task required.'; end if;

  select * into previous from public.activity_logs where actor_id = actor and mutation_id = p_mutation_id;
  if found then
    if previous.record_id <> p_record_id or previous.workspace_id <> p_workspace_id then
      raise check_violation using message = 'This mutation ID belongs to another task.';
    end if;
  elsif task.status_revision = p_expected_revision then
    -- ASSUMPTION: Tasks completed before this migration reopen as Open.
    next_status := case when task.status = 'completed' then coalesce(task.status_before_completion, 'open') else 'completed' end;
    update public.tasks set status = next_status,
      completed_at = case when next_status = 'completed' then now() end
      where id = task.id returning * into task;
    insert into public.activity_logs(workspace_id, actor_id, record_id, event_type, mutation_id)
      values (p_workspace_id, actor, p_record_id, case when next_status = 'completed' then 'task.completed' else 'task.reopened' end, p_mutation_id);
  else
    return jsonb_build_object('conflict', true);
  end if;
  return jsonb_build_object('status', task.status, 'revision', task.status_revision, 'previous', task.status_before_completion);
end;
$$;

create function public.toggle_workspace_task(
  p_workspace_id uuid, p_record_id uuid, p_expected_revision integer, p_mutation_id uuid
) returns jsonb language sql security invoker set search_path = '' as $$
  select nexopsflow_private.toggle_workspace_task(p_workspace_id, p_record_id, p_expected_revision, p_mutation_id);
$$;

revoke all on function nexopsflow_private.toggle_workspace_task(uuid, uuid, integer, uuid) from public, anon, authenticated;
revoke all on function public.toggle_workspace_task(uuid, uuid, integer, uuid) from public, anon, authenticated;
grant execute on function nexopsflow_private.toggle_workspace_task(uuid, uuid, integer, uuid) to authenticated;
grant execute on function public.toggle_workspace_task(uuid, uuid, integer, uuid) to authenticated;
