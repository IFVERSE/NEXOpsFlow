-- Make retries after a free-worker cold start idempotent without exposing
-- anonymous scan capabilities or storing raw visitor addresses.
alter table nexops.public_scans
  add column request_id uuid;

create unique index public_scans_ip_request_id
  on nexops.public_scans(client_ip_hash, request_id)
  where request_id is not null;
