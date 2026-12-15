# Examtice workers

The Fly entrypoint polls the SEO queue, hosted request briefs and private intelligence jobs independently. Set DATABASE_URL for the restricted nexops_worker login using TLS, and set GROQ_API_KEY through Fly secrets. The role starts with NOLOGIN in migrations and requires a separate credential provisioning step. Check queue availability with `select name, last_seen from nexops.worker_health`. The timestamps reflect successful polls, and can pause during long jobs. The private engine uses nexops.jobs and its own approval states. Running the worker does not expose the standalone admin application.

## Scheduled fallback when persistent compute is unavailable

The public repository includes `.github/workflows/background-agents.yml`, which processes at most one leased job from each enabled queue every five minutes. This uses GitHub-hosted runners rather than a permanent machine, so it is periodic and may be delayed. Queue claims remain protected by the existing database leases. It does not alter content publication or human approval rules.

To enable the fallback, open [Repository Actions secrets](https://github.com/IFVERSE/NEXOpsFlow/settings/secrets/actions) and add `NEXOPS_DATABASE_URL` using the restricted TLS-enabled `nexops_worker` connection string. Examtice SEO checks and brief jobs also need `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `EXAMTICE_ORG_ID`. For AI-assisted work, add either `XAI_API_KEY` or `GROQ_API_KEY`. The scheduled workflow prefers xAI Grok when configured and uses Groq if Grok is unavailable; add repository variables `LLM_PROVIDER=xai` and optionally `XAI_MODEL=grok-4.7` to select Grok explicitly. The xAI client calls the Responses API with response storage disabled. API inference usage may be billed by the model provider separately from the public-repository runner.

After saving secrets, run **Actions → Background agents (scheduled fallback) → Run workflow** once. A successful run writes queue timestamps to `nexops.worker_health`; use that table and the action log to confirm queue polling. The workflow skips safely if `NEXOPS_DATABASE_URL` is absent. Never put secret values in the repository, issue tracker, or workflow file.

The authenticated workspace workflow API supports `seo_optimize` for admins with a verified site. Its query row must have at least 30 impressions and average position 4–15; its separately selected page row must have at least 100 impressions and average position 4–15. All five opportunity components are also required, and only a weighted score of at least 70/100 advances. Operator-entered values remain unverified and are not mixed with provider-verified metrics. The UI and deliverable state that separate query/page exports do not establish attribution. Groq returns a structured metadata/content proposal; a hash-bound reviewer approval and manual implementation evidence are required. It never edits or publishes site content.

The generated proposal uses visible questions only. It does not emit FAQPage JSON-LD. Quiz structured data is recommended only when the actual page visibly contains educational flashcard question-and-answer content; it does not suggest Course Info markup for Google Search rich results.

Apply the Supabase migrations in order. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in a trusted shell. For a new account only, provide SUPER_ADMIN_PASSWORD via a password manager and run node scripts/seed-super-admin.mjs. Never send the password to Fly. Existing accounts require manual identity verification before granting a role.

From backend/:

    fly auth login
    fly apps create nexopsflow-worker --org nicholas-ayuk
    fly secrets import --stage < worker.env
    fly deploy --ha=false
    fly status
    fly logs

The import example uses bash; in PowerShell pipe Get-Content from a protected file outside the repository to fly secrets import --stage. Include SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, EXAMTICE_ORG_ID (Supabase organization UUID, not Fly slug) and PUBLIC_ROUTES (comma-separated public paths). Verify www.examtice.com serves without redirects. The worker checks configured routes only. Do not approve a partial sitemap or remove intentional exclusions.

Leave publishing disabled until review. To enable, configure GITHUB_REPOSITORY (owner/repo), GITHUB_BRANCH and GITHUB_TOKEN (contents write for only that repository). Files go under public/. Confirm branch and path before approval. Keep destination settings fixed while approvals are outstanding.

Authenticated organization members insert jobs with organization_id and task_type. Subscribe to jobs and technical_files through Realtime and refetch on reconnect. Compare live_content and draft before explicitly invoking approve_seo with job UUID as a super admin. The worker polls every ten seconds. Failed pushes require manual reconciliation.
