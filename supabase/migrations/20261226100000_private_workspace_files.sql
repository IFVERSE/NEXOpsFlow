-- Idempotency ledger for importing the loopback-only local Request Centre history.
create table if not exists nexopsflow_private.sqlite_request_import_events (
  source_request_id uuid not null,
  source_event_index integer not null check (source_event_index >= 0),
  imported_event_id bigint not null references public.execution_events(id) on delete cascade,
  imported_at timestamptz not null default now(),
  primary key (source_request_id, source_event_index)
);
revoke all on nexopsflow_private.sqlite_request_import_events from public, anon, authenticated;

-- Private workspace file storage.
create table if not exists nexops.sqlite_imported_event_hashes (
  org_id text not null,
  source_hash text not null,
  imported_seq bigint not null references nexops.events(seq) on delete cascade,
  imported_at timestamptz not null default now(),
  primary key (org_id, source_hash)
);
revoke all on nexops.sqlite_imported_event_hashes from public, anon, authenticated;

-- The bucket is private; every object path starts with
-- the workspace UUID and is protected by the existing workspace_members table.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'nexops-workspace-files',
  'NEXOps Workspace Files',
  false,
  20971520,
  array[
    'text/plain','text/markdown','text/csv','application/json','text/html','text/css',
    'text/javascript','application/javascript','text/x-python','application/pdf',
    'image/png','image/jpeg','image/webp','image/svg+xml',
    'audio/mpeg','audio/wav','audio/x-wav','video/mp4','video/webm','application/zip'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.workspace_files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  object_path text not null unique,
  file_name text not null check (length(btrim(file_name)) between 1 and 180),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes between 1 and 20971520),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}
create index if not exists workspace_files_workspace_created_idx
  on public.workspace_files(workspace_id, created_at desc, id);

alter table public.workspace_files enable row level security;
revoke all on public.workspace_files from public, anon, authenticated;
grant select, insert, delete on public.workspace_files to authenticated;

drop policy if exists workspace_files_member_read on public.workspace_files;
create policy workspace_files_member_read on public.workspace_files
for select to authenticated
using (
  exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace_files.workspace_id
      and m.user_id = (select auth.uid())
  )
);

drop policy if exists workspace_files_member_upload on public.workspace_files;
create policy workspace_files_member_upload on public.workspace_files
for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace_files.workspace_id
      and m.user_id = (select auth.uid())
  )
);

drop policy if exists workspace_files_owner_or_admin_delete on public.workspace_files;
create policy workspace_files_owner_or_admin_delete on public.workspace_files
for delete to authenticated
using (
  exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace_files.workspace_id
      and m.user_id = (select auth.uid())
  )
  and (
    owner_id = (select auth.uid())
    or exists (
      select 1 from public.workspace_members m
      where m.workspace_id = workspace_files.workspace_id
        and m.user_id = (select auth.uid())
        and m.role_key = 'admin'
    )
  )
);

alter table storage.objects enable row level security;

drop policy if exists nexops_workspace_files_member_read on storage.objects;
create policy nexops_workspace_files_member_read on storage.objects
for select to authenticated
using (
  bucket_id = 'nexops-workspace-files'
  and (storage.foldername(name))[2] = (select auth.uid()::text)
  and exists (
    select 1 from public.workspace_members m
    where m.workspace_id::text = (storage.foldername(name))[1]
      and m.user_id = (select auth.uid())
  )
);

drop policy if exists nexops_workspace_files_member_upload on storage.objects;
create policy nexops_workspace_files_member_upload on storage.objects
for insert to authenticated
with check (
  bucket_id = 'nexops-workspace-files'
  and exists (
    select 1 from public.workspace_members m
    where m.workspace_id::text = (storage.foldername(name))[1]
      and m.user_id = (select auth.uid())
  )
);

drop policy if exists nexops_workspace_files_owner_or_admin_delete on storage.objects;
create policy nexops_workspace_files_owner_or_admin_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'nexops-workspace-files'
  and exists (
    select 1 from public.workspace_members member
    where member.workspace_id::text = (storage.foldername(name))[1]
      and member.user_id = (select auth.uid())
  )
  and (
    owner_id = (select auth.uid()::text)
    or exists (
      select 1 from public.workspace_members m
      where m.workspace_id::text = (storage.foldername(name))[1]
        and m.user_id = (select auth.uid())
        and m.role_key = 'admin'
    )
  )
);
),
  created_at timestamptz not null default now(),
  check (split_part(object_path, '/', 1) = workspace_id::text),
  check (split_part(object_path, '/', 2) = owner_id::text)
);
create index if not exists workspace_files_workspace_created_idx
  on public.workspace_files(workspace_id, created_at desc, id);

alter table public.workspace_files enable row level security;
revoke all on public.workspace_files from public, anon, authenticated;
grant select, insert, delete on public.workspace_files to authenticated;

drop policy if exists workspace_files_member_read on public.workspace_files;
create policy workspace_files_member_read on public.workspace_files
for select to authenticated
using (
  exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace_files.workspace_id
      and m.user_id = (select auth.uid())
  )
);

drop policy if exists workspace_files_member_upload on public.workspace_files;
create policy workspace_files_member_upload on public.workspace_files
for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace_files.workspace_id
      and m.user_id = (select auth.uid())
  )
);

drop policy if exists workspace_files_owner_or_admin_delete on public.workspace_files;
create policy workspace_files_owner_or_admin_delete on public.workspace_files
for delete to authenticated
using (
  owner_id = (select auth.uid())
  or exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace_files.workspace_id
      and m.user_id = (select auth.uid())
      and m.role_key = 'admin'
  )
);

drop policy if exists nexops_workspace_files_member_read on storage.objects;
create policy nexops_workspace_files_member_read on storage.objects
for select to authenticated
using (
  bucket_id = 'nexops-workspace-files'
  and exists (
    select 1 from public.workspace_members m
    where m.workspace_id::text = (storage.foldername(name))[1]
      and m.user_id = (select auth.uid())
  )
);

drop policy if exists nexops_workspace_files_member_upload on storage.objects;
create policy nexops_workspace_files_member_upload on storage.objects
for insert to authenticated
with check (
  bucket_id = 'nexops-workspace-files'
  and exists (
    select 1 from public.workspace_members m
    where m.workspace_id::text = (storage.foldername(name))[1]
      and m.user_id = (select auth.uid())
  )
);

drop policy if exists nexops_workspace_files_owner_or_admin_delete on storage.objects;
create policy nexops_workspace_files_owner_or_admin_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'nexops-workspace-files'
  and (
    owner_id = (select auth.uid()::text)
    or exists (
      select 1 from public.workspace_members m
      where m.workspace_id::text = (storage.foldername(name))[1]
        and m.user_id = (select auth.uid())
        and m.role_key = 'admin'
    )
  )
);
