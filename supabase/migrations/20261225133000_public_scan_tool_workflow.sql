-- Persist deterministic tool selection and actual per-tool outcomes. Imports
-- remain private to the worker schema and expire with their anonymous scan.
alter table nexops.public_scans
  drop constraint public_scans_intent_check;

alter table nexops.public_scans
  add constraint public_scans_intent_check
    check (intent in ('Audit my site','Check speed','Fix my SEO files','Find content gaps',
                      'Check AI crawler access','Import keywords','Custom request')),
  add column request_text text not null default '' check (length(request_text)<=2000),
  add column selected_tools jsonb not null default '["audit","speed","seo_files","ai_access"]'::jsonb
    check (jsonb_typeof(selected_tools)='array' and jsonb_array_length(selected_tools) between 1 and 6 and pg_column_size(selected_tools)<=4096),
  add column tool_inputs jsonb not null default '{}'::jsonb
    check (jsonb_typeof(tool_inputs)='object' and pg_column_size(tool_inputs)<=262144),
  add column tool_runs jsonb not null default '[]'::jsonb
    check (jsonb_typeof(tool_runs)='array' and pg_column_size(tool_runs)<=262144),
  add column approved_fixes jsonb not null default '[]'::jsonb
    check (jsonb_typeof(approved_fixes)='array' and pg_column_size(approved_fixes)<=65536),
  add column package_sha256 text check (package_sha256 is null or package_sha256 ~ '^[a-f0-9]{64}$');

create index public_scans_target_tools_cache
  on nexops.public_scans(target_url,selected_tools,updated_at desc) where status='succeeded';
