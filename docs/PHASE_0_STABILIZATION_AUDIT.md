# Phase 0 — Stabilization and audit

**Repository:** `IFVERSE/NEXOpsFlow`  
**Baseline:** `main` at `a19806d6bf83d935f09aba19eae4773213888a03`  
**Audit date:** 31 December 2026  
**Scope:** Repository and GitHub Actions inspection; no live database or hosting changes.

## Executive result

Phase 0 confirms that the project has a usable application, database and worker foundation, but the scheduled worker was not healthy at the time of inspection. The immediate blocker is a PostgreSQL connection URI that reaches the Supabase pooler without a password.

This phase adds fail-fast URI validation, aligns the scheduled workflow with the canonical `NEXOPS_DATABASE_URL` variable, adds automated tests and documents the required secret repair. It does **not** change the live secret, deploy a hosting change, apply database migrations, or modify production data.

## Findings

### 1. Scheduled background worker — blocking

The latest inspected scheduled run was [52857421771](https://github.com/IFVERSE/NEXOpsFlow/actions/runs/52857421771), created on 30 December 2026. Checkout and Python dependency installation succeeded. The worker then failed opening its PostgreSQL connection with:

```text
psycopg.OperationalError:
fe_sendauth: no password supplied
```

The same scheduled workflow had repeated failures in the inspected run history. The available log proves that the connection attempt did not supply a database password. It does not expose the repository secret's value, so the precise source of the malformed URI cannot be confirmed from repository access alone.

**Change in this phase:** `backend/worker_config.py` validates the PostgreSQL URI before connecting. It requires a PostgreSQL scheme, host, username, database name, password and TLS mode (`sslmode=require`, `verify-ca` or `verify-full`). It never echoes the URI or credentials. `NEXOPS_DATABASE_URL` is preferred; `DATABASE_URL` remains a compatibility fallback for existing deployments.

**Workflow change:** `.github/workflows/background-agents.yml` now passes the repository secret using `NEXOPS_DATABASE_URL` and runs a no-secret-output preflight before installing worker dependencies or starting queue processing.

**Still requires an owner action:** update the repository Actions secret `NEXOPS_DATABASE_URL` with the TLS-enabled Supabase PostgreSQL Session Pooler URI and correct database password. Follow [worker queue operations](worker-queue-operations.md#github-actions-worker-database-configuration). The code change cannot supply a missing secret value.

### 2. Application surfaces and data models — consolidation work remains

The repository has two related application surfaces: the Studio hash-router shell and a separate App Router platform area. The Studio task flow reads and writes `studio_tasks`/`studio_history`, while workspace task and deliverable pages use `tasks`, `deliverables` and `approvals`.

This is a verified structural duplication, not proof that either store is unused. Phase 0 deliberately does not delete, merge or rewrite either model. Phase 1/2 must define the canonical application routes and data ownership, inventory existing records, plan an additive migration, and verify rollback before retiring the duplicate path.

### 3. Database migration and authorization baseline

At the baseline commit, the repository contains 25 ordered SQL migration files. The migrations define organization/workspace membership, tasks, deliverables, approvals, validation, execution records, worker leases and private storage. Core workspace tables have RLS policies.

Repository migrations and embedded PostgreSQL tests provide a useful validation baseline. They do not prove that the live Supabase project has every migration applied or that live RLS policies match the checked-in state. Confirm live migration history and test access with non-production identities before making schema changes.

### 4. Frontend performance — known release gate

The latest inspected interaction-performance evidence was run [51917446162](https://github.com/IFVERSE/NEXOpsFlow/actions/runs/51917446162), from 26 December 2026. It exceeded configured client JavaScript budgets: approximately 1.05 MB decoded on the Studio home and 1.42 MB on Request Centre. The logged mobile Request Centre LCP was approximately 4.18 seconds.

This is a Phase 1 application-consolidation and performance task. Do not lower performance budgets to hide the result; profile and reduce actual client work, then rerun the same checks.

### 5. Existing checks

The inspected 26 December feature-validation and Python backend-test runs succeeded. On this Phase 0 branch, the PR feature-validation workflow also passed — including npm ci, lint, typecheck, Node tests and the Next.js production build — and the Python backend test workflow passed on 31 December 2026. The interaction-performance workflow failed its configured budgets on the earlier baseline and was not re-run because this phase does not change frontend code. The scheduled background worker failed during PostgreSQL connection setup. These are the observed results.

## Phase 0 changes

| File | Change |
|---|---|
| `backend/worker_config.py` | New safe PostgreSQL URI validation helper |
| `backend/hosted_worker.py` | Uses the shared validator before opening worker connections |
| `backend/test_worker_config.py` | Tests canonical/legacy variables, missing password, TLS, scheme and malformed URI |
| `.github/workflows/background-agents.yml` | Canonical secret mapping and fail-fast preflight |
| `docs/worker-queue-operations.md` | Exact secret repair and post-run verification procedure |
| `docs/PHASE_0_STABILIZATION_AUDIT.md` | This audit and handoff record |

## Operator action required

1. In GitHub repository settings, update the existing Actions secret named `NEXOPS_DATABASE_URL`.
2. Use the Supabase PostgreSQL Session Pooler URI, with the database password inserted and URI-reserved password characters percent-encoded.
3. Ensure the URI includes `sslmode=require`.
4. Manually dispatch **Background agents (scheduled fallback)**.
5. Verify the preflight passes, the worker reaches the database, fresh `nexops.worker_health` timestamps are written, and a test job reaches a recorded terminal state.

Do not send the secret to ChatGPT or commit it to the repository.

## Phase 0 exit checklist

- [x] Inspect baseline repository, worker entrypoint, deployment workflow and migration inventory.
- [x] Confirm failure reason from a real GitHub Actions log.
- [x] Add URI validation without logging secret material.
- [x] Make the scheduled workflow use the canonical environment variable.
- [x] Add focused automated tests.
- [x] Document the secret repair and verification procedure.
- [ ] Owner updates the GitHub Actions database secret.
- [ ] A manually dispatched worker run successfully connects and records a heartbeat/job outcome.
- [x] Run branch feature-validation and Python backend test workflows; both passed on 31 December 2026.
- [ ] Review live Supabase migration history and backup/recovery readiness before any schema migration.

## Safety and scope

No production branch was changed. No production deployment, live Supabase setting, GitHub secret, database row, migration history or customer data was modified as part of this code change. The changes are intended for review on the dedicated Phase 0 feature branch.
