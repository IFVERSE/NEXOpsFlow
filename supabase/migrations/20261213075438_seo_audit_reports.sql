-- CLI results are independent of file approvals. Importing evidence never releases a file.
create table public.seo_audit_reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  captured_at timestamptz not null,
  imported_at timestamptz not null default now(),
  digest text not null check (digest ~ '^[a-f0-9]{64}$'),
  report jsonb not null check (
    (report @> '{"schema":1,"complete":true,"target":"https://www.examtice.com"}'
     and report->'exit_code' in ('0'::jsonb,'1'::jsonb)
     and jsonb_array_length(report->'checked') > 0
     and jsonb_typeof(report->'findings')='array'
     and jsonb_typeof(report->'groups')='array') is true
  ),
  unique(workspace_id,digest,captured_at)
);
create index seo_reports_latest on public.seo_audit_reports(workspace_id,captured_at desc);
alter table public.seo_audit_reports enable row level security;
revoke all on public.seo_audit_reports from public,anon,authenticated,service_role;
grant select on public.seo_audit_reports to authenticated;
grant select,insert on public.seo_audit_reports to service_role;
create policy engineering_reports on public.seo_audit_reports for select to authenticated using (
  exists (select 1 from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
    where m.workspace_id=seo_audit_reports.workspace_id and m.user_id=(select auth.uid())
      and w.key='workspace-7' and m.role_key in ('reviewer','admin'))
);
