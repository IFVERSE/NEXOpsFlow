-- Private, reviewer-scoped evidence briefs. Report bodies and PDFs never live in the public repository.
create table public.examtice_seo_briefs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  report_id text not null check (report_id ~ '^examtice-seo-update-[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  as_of date not null,
  requested_period text not null check (length(requested_period) <= 120),
  report jsonb not null check (jsonb_typeof(report)='object' and report->>'schema_version'='1' and pg_column_size(report)<=262144),
  report_pdf bytea not null check (octet_length(report_pdf)<=1048576),
  report_sha256 text not null check (report_sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  unique(workspace_id,report_id)
);

alter table public.examtice_seo_briefs enable row level security;
revoke all on public.examtice_seo_briefs from public, anon, authenticated;
grant select on public.examtice_seo_briefs to authenticated;
create policy examtice_seo_brief_reviewers_read on public.examtice_seo_briefs
  for select to authenticated
  using (exists (
    select 1 from public.workspace_members wm
    join public.workspaces w on w.id=wm.workspace_id and w.organization_id=wm.organization_id
    join public.organizations o on o.id=w.organization_id
    where wm.workspace_id=examtice_seo_briefs.workspace_id
      and wm.user_id=(select auth.uid())
      and wm.role_key in ('admin','reviewer')
      and w.key='workspace-7'
      and lower(o.name)='examtice'
  ));
