-- Credentials are provisioned separately, never stored in migrations.
create role nexops_worker nologin;
grant usage on schema nexops to nexops_worker;
grant select, insert, update, delete on nexops.docs, nexops.jobs to nexops_worker;
grant select, insert on nexops.events to nexops_worker;
grant select on nexops.members to nexops_worker;
grant usage on all sequences in schema nexops to nexops_worker;

create table nexops.worker_health (
  name text primary key,
  last_seen timestamptz not null default now()
);
alter table nexops.worker_health enable row level security;
create policy worker_only on nexops.worker_health to nexops_worker using (true) with check (true);
grant select, insert, update on nexops.worker_health to nexops_worker;

alter table public.workflow_runs
  add column claim_id uuid,
  add column leased_until timestamptz,
  add column attempts integer not null default 0;
create index workflow_claimable on public.workflow_runs (created_at)
  where workflow_id='request-brief@1' and status in ('queued','running');

create function nexops.claim_brief(tenant uuid)
returns table(run_id uuid, claim uuid, title text, description text)
language plpgsql security definer set search_path='' as $$
declare
  job public.workflow_runs%rowtype;
begin
  select w.* into job from public.workflow_runs w
    join public.operational_requests r on r.id=w.request_id
    where r.organization_id=tenant and w.workflow_id='request-brief@1'
    and (w.status='queued' or (w.status='running' and w.leased_until < now()))
    order by w.created_at limit 1 for update of w skip locked;
  if not found then return; end if;
  if job.attempts >= 3 then
    update public.workflow_runs set status='failed',claim_id=null,leased_until=null where id=job.id;
    insert into public.execution_events(request_id,event_type) values(job.request_id,'workflow.failed');
    return;
  end if;
  update public.workflow_runs set status='running',attempts=attempts+1,
    claim_id=gen_random_uuid(),leased_until=now()+interval '3 minutes'
    where id=job.id returning * into job;
  return query select job.id, job.claim_id, r.title, r.description
    from public.operational_requests r where r.id=job.request_id;
end $$;

create function nexops.finish_brief(run uuid, token uuid, brief text, steps jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  req uuid;
  ok boolean := nullif(btrim(brief),'') is not null;
begin
  update public.workflow_runs set status=case when ok then 'succeeded' else 'failed' end,
    claim_id=null,leased_until=null
    where id=run and workflow_id='request-brief@1' and status='running'
      and claim_id=token and leased_until>clock_timestamp() returning request_id into req;
  if not found then return false; end if;
  insert into public.tool_runs(run_id,position,tool_id,status)
    select run, ord-1, item->>'toolId',item->>'status'
    from jsonb_array_elements(steps) with ordinality as rows(item,ord);
  if ok then
    insert into public.execution_deliverables(run_id,title,content) values(run,'Request brief',brief);
  end if;
  insert into public.execution_events(request_id,event_type)
    values(req,case when ok then 'workflow.succeeded' else 'workflow.failed' end);
  return true;
end $$;

revoke all on function nexops.claim_brief(uuid), nexops.finish_brief(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function nexops.claim_brief(uuid), nexops.finish_brief(uuid,uuid,text,jsonb) to nexops_worker;
