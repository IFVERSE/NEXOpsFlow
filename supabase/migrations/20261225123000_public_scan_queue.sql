-- Anonymous public scans live in the private nexops schema, separate from workspace records.
create table nexops.public_scans (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  target_url text not null check (length(target_url) between 8 and 2048),
  domain text not null check (length(domain) between 1 and 253),
  intent text not null default 'Audit my site' check (intent in ('Audit my site','Check speed','Fix my SEO files','Find content gaps')),
  client_ip_hash text not null check (client_ip_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed')),
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps)='array' and pg_column_size(steps)<=32768),
  result jsonb check (result is null or (jsonb_typeof(result)='object' and pg_column_size(result)<=524288)),
  files jsonb not null default '{}'::jsonb check (jsonb_typeof(files)='object' and pg_column_size(files)<=1048576),
  counts_toward_daily boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '24 hours'
);
create index public_scans_queue on nexops.public_scans(created_at) where status='queued';
create index public_scans_ip_hour on nexops.public_scans(client_ip_hash,created_at desc) where counts_toward_daily;
create index public_scans_domain_active on nexops.public_scans(domain) where status in ('queued','running');
create index public_scans_cache on nexops.public_scans(target_url,updated_at desc) where status='succeeded';
alter table nexops.public_scans enable row level security;
revoke all on nexops.public_scans from public,anon,authenticated,service_role;
grant select,insert,update,delete on nexops.public_scans to nexops_worker;
create policy public_scan_worker_only on nexops.public_scans to nexops_worker using (true) with check (true);
