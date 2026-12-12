# Examtice worker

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
