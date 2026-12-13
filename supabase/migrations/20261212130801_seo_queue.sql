create table public.user_roles (
  user_id uuid primary key references auth.users on delete cascade,
  role text not null check (role = 'super_admin')
);
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users,
  organization_id uuid not null references public.organizations,
  target_url text not null default 'https://www.examtice.com/' check (target_url = 'https://www.examtice.com/'),
  task_type text not null check (task_type in ('audit','robots.txt','sitemap.xml','llms.txt')),
  status text not null default 'pending' check (status in ('pending','processing','awaiting_approval','approved_for_push','pushing','completed','failed')),
  logs text not null default '',
  approved_by uuid references auth.users,
  approved_at timestamptz,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create index jobs_queue on public.jobs(organization_id,status,created_at);
create table public.technical_files (
  job_id uuid primary key references public.jobs,
  live_content text,
  draft text not null,
  explanation jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.user_roles enable row level security;
alter table public.jobs enable row level security;
alter table public.technical_files enable row level security;
revoke all on public.user_roles, public.jobs, public.technical_files from public, anon, authenticated;
grant select on public.user_roles, public.jobs, public.technical_files to authenticated;
grant insert (organization_id, task_type) on public.jobs to authenticated;
grant all on public.user_roles, public.jobs, public.technical_files to service_role;
create policy own_role on public.user_roles for select to authenticated using (user_id = (select auth.uid()));
create policy enqueue on public.jobs for insert to authenticated with check (
  exists (select from public.organization_memberships member where member.organization_id = jobs.organization_id and member.user_id = auth.uid())
);
create policy read_jobs on public.jobs for select to authenticated using (
  owner_id = (select auth.uid()) or exists (select from public.user_roles where role = 'super_admin')
);
create policy read_files on public.technical_files for select to authenticated using (exists (select from public.jobs where id = job_id));

create function public.approve_seo(job uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.jobs set status = 'approved_for_push', approved_by = auth.uid(), approved_at = now()
  where id = job and status = 'awaiting_approval'
    and exists (select from public.technical_files where job_id = job)
    and exists (select from public.user_roles where user_id = auth.uid() and role = 'super_admin');
  if not found then raise exception 'Approval denied'; end if;
end $$;
revoke all on function public.approve_seo(uuid) from public, anon;
grant execute on function public.approve_seo(uuid) to authenticated;

create function public.claim_seo(tenant uuid, publishing boolean) returns setof public.jobs language plpgsql set search_path = '' as $$
begin
  update public.jobs set status = 'failed', logs = logs || E'\nWorker timed out. Check repository before retrying.'
    where organization_id = tenant and status in ('processing','pushing') and claimed_at < now() - interval '30 minutes';
  return query update public.jobs set claimed_at = now(), status = case status when 'pending' then 'processing' else 'pushing' end
  where id = (select candidate.id from public.jobs candidate where organization_id = tenant and
    (status = 'pending' or (publishing and status = 'approved_for_push' and exists (
      select from public.user_roles where user_id = candidate.approved_by and role = 'super_admin')))
    order by created_at limit 1 for update skip locked) returning *;
end $$;
revoke all on function public.claim_seo(uuid,boolean) from public, anon, authenticated;
grant execute on function public.claim_seo(uuid,boolean) to service_role;
do $$ begin
  if exists (select from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.jobs, public.technical_files;
  end if;
end $$;
