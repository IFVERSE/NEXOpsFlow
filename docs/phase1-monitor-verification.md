# Phase 1: controlled monitor verification

This run proves one complete, read-only monitor request through the deployed authenticated
workspace API and the NEXOpsFlow worker. It is deliberately manual; it does not insert rows
directly into production tables, does not consume unrelated queue items, and does not touch
the separate `public.jobs` SEO queue or `cron.job` schedules.

## Required configuration

In **GitHub → IFVERSE/NEXOpsFlow → Settings → Secrets and variables → Actions**, confirm
these repository secrets exist:

- `NEXOPS_DATABASE_URL`: TLS-enabled Supabase PostgreSQL Session Pooler URI for the
  restricted NEXOps worker login; it must include `sslmode=require`.
- `SUPABASE_URL`: URL of the same Supabase project used by Render.
- `SUPABASE_SERVICE_ROLE_KEY`: the server-side service role key for that project.
- `NEXOPS_PHASE1_BEARER_TOKEN`: a current, short-lived Supabase access token belonging
  to a workspace administrator. Store it as a secret; never paste it into chat, a workflow
  input, an issue, a commit, or a log. Refresh this secret immediately before a manually
  triggered run if the token has expired.

Do not use a Supabase API key as the PostgreSQL database password. Do not put any of these
values in GitHub repository variables or source files.

## Run it from main

1. Merge the Phase 1 implementation to `main` and allow the Render service to deploy that
   commit. The worker code now records `job.claimed` and `job.finished` events.
2. Open **Actions → Phase 1 controlled monitor verification → Run workflow** and select
   `main`.
3. Supply:
   - `api_url`: the HTTPS base URL of the Render NEXOpsFlow service.
   - `workspace_id`: the UUID of the Examtice workspace, not the organization UUID.
   - `asset_id`: the UUID of the verified `www.examtice.com` website asset in that
     workspace.
4. Run the workflow. The bearer token is read only from the Actions secret.

The API checks that the caller is an administrator of the selected workspace and that the
website asset is verified and still valid. It derives the crawl host from that verified asset.
The monitor is restricted to one page, uses the existing authorized crawler, and does not
publish or modify website content. The worker re-checks website ownership while crawling.

## What the runner does

1. Creates one unique request through the authenticated `POST /workspace` API using a new
   submission UUID as its idempotency key.
2. Enqueues the request through the existing Engine/Store workflow mechanism.
3. Waits for the Render worker. If the exact request remains queued, or its lease has expired,
   the Actions runner invokes the same worker implementation with an exact workspace and
   request filter. It cannot claim another workspace's job or another request's job.
4. Reads the request, tasks, deliverable, lease metadata, and events from the scoped
   `nexops` records and validates the audit hash chain.

The runner does not delete the test request if a check fails. It also does not clean up or
change any pre-existing jobs.

## Passing criteria

A successful run prints a request ID and confirms:

- one `job.claimed` event with a recorded worker identity and future lease expiry;
- exactly four monitor tasks (`intake`, `crawl`, `diagnose`, `report`), all `succeeded`;
- a non-empty `deliverable` document with `kind=report` and `status=final` in
  `nexops.docs`;
- a `job.finished` event reporting request status `completed`;
- task start/success audit events and a valid workspace audit hash chain in `nexops.events`;
- no remaining `nexops.jobs` row for the completed request.

An empty queue row after success is expected: the current Store removes a completed lease.
The durable evidence is the request/task/report documents and the audit events, not a retained
queue row.

## Boundaries

- This is a core `nexops.jobs` test, not a `public.jobs` SEO publishing test.
- The workflow uses the authenticated workspace API and therefore requires real membership
  and a verified asset. Do not fabricate membership, workspace, or asset IDs.
- If the Phase 1 workflow fails with a missing `job.claimed` event after the request has
  completed, the Render worker may still be running an older deployment. Deploy the merged
  commit to Render and rerun with a fresh bearer token.
- Do not enable paid LLM providers for this test. `LLM_ALLOW_PAID=0` is set in the workflow.
