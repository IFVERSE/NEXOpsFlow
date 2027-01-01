# Worker queue operations

The Render FastAPI service always starts its supervisor. Intelligence is always configured; SEO and brief workers are configured when `EXAMTICE_ORG_ID` is set. Missing or invalid database configuration appears as a degraded worker. Use the dedicated `nexops_render_worker` session-pooler login, which inherits the restricted `nexops_worker` grants; store its TLS connection string in Render environment settings. Check process liveness at `/health`, database and worker readiness at `/ready`, and durable queue heartbeats with `select name, last_seen from nexops.worker_health`. Heartbeats are written after successful queue polls and can pause during long jobs. The private engine uses `nexops.jobs` and its own approval states. Running the worker does not expose the standalone admin application. See [Render deployment](render-worker.md) for service setup.

## Scheduled fallback when persistent compute is unavailable

The public repository includes `.github/workflows/background-agents.yml`, which processes at most one leased job from each enabled queue every five minutes. This uses GitHub-hosted runners rather than a permanent machine, so it is periodic and may be delayed. Queue claims remain protected by the existing database leases. It does not alter content publication or human approval rules.

To enable the fallback, open [Repository Actions secrets](https://github.com/IFVERSE/NEXOpsFlow/settings/secrets/actions) and add `NEXOPS_DATABASE_URL` using the restricted TLS-enabled `nexops_worker` connection string. Examtice SEO checks and brief jobs also need `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `EXAMTICE_ORG_ID`. For AI-assisted work, add either `XAI_API_KEY` or `GROQ_API_KEY`. The scheduled workflow prefers xAI Grok when configured and uses Groq if Grok is unavailable; add repository variables `LLM_PROVIDER=xai` and optionally `XAI_MODEL=grok-4.7` to select Grok explicitly. The xAI client calls the Responses API with response storage disabled. API inference usage may be billed by the model provider separately from the public-repository runner.

After saving secrets, run **Actions → Background agents (scheduled fallback) → Run workflow** once. A successful run writes queue timestamps to `nexops.worker_health`; use that table and the action log to confirm queue polling. The workflow skips safely if `NEXOPS_DATABASE_URL` is absent. Never put secret values in the repository, issue tracker, or workflow file.

Generated workspace deliverables are stored as tenant-scoped records in `nexops.docs`. A member can download a specific deliverable as a versioned JSON attachment through `GET /workspace/{workspace}/requests/{request_id}/deliverables/{deliverable_id}/download`, sending the same Supabase bearer token used for `/workspace`. The API re-checks workspace membership, request ownership (or reviewer/admin role), and deliverable membership in that request before returning the content. The workspace Agent Workflows panel exposes this through the same-origin Next.js download route, which forwards the signed-in Supabase session to Render and streams the attachment back. Responses are private/no-store and capped at 10 MiB. This is a structured-data export, not a binary object-storage service; it does not execute uploaded code, publish files, or create signed public links. The follow-on private file bucket, local SQLite history import commands, and browser-only JavaScript sandbox are documented in [Supabase history and private storage](supabase-history-private-storage-sandbox.md).

The authenticated workspace workflow API supports `seo_optimize` for admins with a verified site. Its query row must have at least 30 impressions and average position 4–15; its separately selected page row must have at least 100 impressions and average position 4–15. All five opportunity components are also required, and only a weighted score of at least 70/100 advances. Operator-entered values remain unverified and are not mixed with provider-verified metrics. The UI and deliverable state that separate query/page exports do not establish attribution. Groq returns a structured metadata/content proposal; a hash-bound reviewer approval and manual implementation evidence are required. It never edits or publishes site content.

The generated proposal uses visible questions only. It does not emit FAQPage JSON-LD. Quiz structured data is recommended only when the actual page visibly contains educational flashcard question-and-answer content; it does not suggest Course Info markup for Google Search rich results.

Apply the Supabase migrations in order. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in a trusted shell. For a new account only, provide SUPER_ADMIN_PASSWORD via a password manager and run node scripts/seed-super-admin.mjs. Never send the password to a worker deployment. Existing accounts require manual identity verification before granting a role.

Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `EXAMTICE_ORG_ID` (Supabase organization UUID), and `PUBLIC_ROUTES` (comma-separated public paths) in the appropriate hosted environment. Verify www.examtice.com serves without redirects. The worker checks configured routes only. Do not approve a partial sitemap or remove intentional exclusions.

Leave publishing disabled until review. To enable, configure GITHUB_REPOSITORY (owner/repo), GITHUB_BRANCH and GITHUB_TOKEN (contents write for only that repository). Files go under public/. Confirm branch and path before approval. Keep destination settings fixed while approvals are outstanding.

Authenticated organization members insert jobs with organization_id and task_type. Subscribe to jobs and technical_files through Realtime and refetch on reconnect. Compare live_content and draft before explicitly invoking approve_seo with job UUID as a super admin. The worker polls every ten seconds. Failed pushes require manual reconciliation.


## GitHub Actions worker database configuration

The scheduled workflow reads the repository Actions secret named `NEXOPS_DATABASE_URL`. This is the canonical variable name; the Python worker also accepts the legacy `DATABASE_URL` name for existing Render and local deployments.

Use a TLS-enabled PostgreSQL **Session Pooler** connection URI from the Supabase dashboard. The URI must contain the database username, database password, host, database name and `sslmode=require`. If the password contains URI-reserved characters, percent-encode them before saving the URI. Never use the Supabase publishable key or service-role/secret API key as the PostgreSQL password.

To repair the currently failing scheduled worker:

1. Open GitHub → repository **Settings → Secrets and variables → Actions**.
2. Update the existing `NEXOPS_DATABASE_URL` repository secret. Do not paste its value into an issue, commit, chat, or workflow log.
3. Run **Actions → Background agents (scheduled fallback) → Run workflow**.
4. Confirm the job passes **Validate worker database URI** and **Process one item per configured queue**.
5. Confirm fresh rows in `nexops.worker_health` and inspect the run history. A successful URI preflight is structural validation only; a fresh worker heartbeat and a recorded job outcome prove the database connection and queue processing worked.

The preflight never prints the connection URI or password. It rejects missing credentials and disabled TLS before attempting a database connection.
