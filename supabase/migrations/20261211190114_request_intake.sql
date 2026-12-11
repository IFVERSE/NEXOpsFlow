-- Accept a request, create its queued run and record intake in one transaction.
create function public.enqueue_request_brief(
  p_organization_id uuid,
  p_submission_id uuid,
  p_title text,
  p_description text,
  p_priority text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  request_row public.operational_requests%rowtype;
  request_id_created uuid;
begin
  if actor is null or not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_organization_id and m.user_id = actor
  ) then
    raise insufficient_privilege using message = 'Organization membership required.';
  end if;

  p_title := btrim(p_title);
  p_description := btrim(p_description);
  insert into public.operational_requests
    (organization_id, requested_by, submission_id, title, description, priority)
    values (p_organization_id, actor, p_submission_id, p_title, p_description, p_priority)
    on conflict (organization_id, requested_by, submission_id) do nothing
    returning id into request_id_created;

  if request_id_created is null then
    select * into strict request_row from public.operational_requests r
    where r.organization_id = p_organization_id and r.requested_by = actor and r.submission_id = p_submission_id;
    if (request_row.title, request_row.description, request_row.priority) is distinct from
       (p_title, p_description, p_priority) then
      raise unique_violation using message = 'Submission ID already belongs to a different request.';
    end if;
    return request_row.id;
  end if;

  insert into public.workflow_runs (request_id, workflow_id, status)
    values (request_id_created, 'request-brief@1', 'queued');
  insert into public.execution_events (request_id, actor_id, event_type)
    values (request_id_created, actor, 'request.submitted');
  return request_id_created;
end;
$$;

revoke execute on function public.enqueue_request_brief(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.enqueue_request_brief(uuid, uuid, text, text, text) to authenticated;
