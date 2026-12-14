-- Persist Search Console analyses and their original uploads per submitting user.
-- Access stays on the authenticated Supabase client; no service-role key is used.
create table if not exists public.analysis_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  target_url text not null check (length(target_url) between 8 and 2048),
  status text not null check (status in ('running', 'succeeded', 'failed')),
  analyzer_version text not null check (length(analyzer_version) between 1 and 80),
  summary jsonb,
  error text check (error is null or length(error) <= 1000),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint analysis_runs_finished_state check (
    (status = 'running' and finished_at is null) or
    (status <> 'running' and finished_at is not null)
  )
);

create table if not exists public.analysis_exports (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.analysis_runs(id) on delete cascade,
  format text not null check (format in ('text/csv', 'application/zip')),
  encoding text not null check (encoding in ('utf-8', 'base64')),
  filename text not null check (length(filename) between 1 and 180),
  content text not null check (length(content) between 1 and 700000),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  byte_size integer not null check (byte_size between 1 and 524288),
  created_at timestamptz not null default now(),
  constraint analysis_exports_encoding_matches_format check (
    (format = 'text/csv' and encoding = 'utf-8') or
    (format = 'application/zip' and encoding = 'base64')
  ),
  constraint analysis_exports_unique_input unique (run_id, format, sha256)
);

create index if not exists analysis_runs_owner_created_idx
  on public.analysis_runs(owner_id, created_at desc);
create index if not exists analysis_exports_run_created_idx
  on public.analysis_exports(run_id, created_at);

alter table public.analysis_runs enable row level security;
alter table public.analysis_runs force row level security;
alter table public.analysis_exports enable row level security;
alter table public.analysis_exports force row level security;

revoke all on public.analysis_runs, public.analysis_exports from public, anon, authenticated;
grant select, insert, update on public.analysis_runs to authenticated;
grant select, insert on public.analysis_exports to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='analysis_runs' and policyname='analysis_runs_owner_read') then
    create policy analysis_runs_owner_read on public.analysis_runs
      for select to authenticated using (owner_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='analysis_runs' and policyname='analysis_runs_super_admin_insert') then
    create policy analysis_runs_super_admin_insert on public.analysis_runs
      for insert to authenticated with check (
        owner_id = (select auth.uid()) and exists (
          select 1 from public.user_roles role_row
          where role_row.user_id = (select auth.uid()) and role_row.role = 'super_admin'
        )
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='analysis_runs' and policyname='analysis_runs_super_admin_update') then
    create policy analysis_runs_super_admin_update on public.analysis_runs
      for update to authenticated using (
        owner_id = (select auth.uid()) and exists (
          select 1 from public.user_roles role_row
          where role_row.user_id = (select auth.uid()) and role_row.role = 'super_admin'
        )
      ) with check (
        owner_id = (select auth.uid()) and exists (
          select 1 from public.user_roles role_row
          where role_row.user_id = (select auth.uid()) and role_row.role = 'super_admin'
        )
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='analysis_runs' and policyname='analysis_runs_transition_guard') then
    create policy analysis_runs_transition_guard on public.analysis_runs
      as restrictive for update to authenticated using (status = 'running') with check (status <> 'running');
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='analysis_exports' and policyname='analysis_exports_owner_read') then
    create policy analysis_exports_owner_read on public.analysis_exports
      for select to authenticated using (exists (
        select 1 from public.analysis_runs run_row
        where run_row.id = analysis_exports.run_id and run_row.owner_id = (select auth.uid())
      ));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='analysis_exports' and policyname='analysis_exports_super_admin_insert') then
    create policy analysis_exports_super_admin_insert on public.analysis_exports
      for insert to authenticated with check (exists (
        select 1 from public.analysis_runs run_row
        where run_row.id = analysis_exports.run_id
          and run_row.owner_id = (select auth.uid())
          and exists (
            select 1 from public.user_roles role_row
            where role_row.user_id = (select auth.uid()) and role_row.role = 'super_admin'
          )
      ));
  end if;
end $$;
