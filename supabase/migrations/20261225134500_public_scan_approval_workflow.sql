alter table nexops.public_scans
  add column workflow_step text not null default 'request'
    check (workflow_step in ('request','scan','findings','recommendations','approve','deliver'));

create index public_scans_workflow_expiry on nexops.public_scans(expires_at,workflow_step);
