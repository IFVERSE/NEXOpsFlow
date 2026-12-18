# Deployment

NEXOpsFlow deploys from one repository: the Next.js app at the repository root goes to Vercel; `backend/` runs as a Docker web service on Render; PostgreSQL and Auth are in Supabase. Git, GitHub Actions and the Supabase, Render and Vercel free tiers are sufficient for the documented workflow. GitLens Pro is not required.

## 1. Supabase

1. In the Supabase Dashboard, select the NEXOpsFlow project and copy its Project URL and publishable key.
2. In a terminal at the repository root, authenticate and link the Supabase CLI:

   ```powershell
   supabase login
   supabase link --project-ref hxmrmfgamgaiculshssh
   ```

3. Apply the checked-in migrations to the linked hosted project:

   ```powershell
   supabase db push
   ```

   To validate migrations against a disposable local Supabase stack instead, install/start Docker Desktop and run `supabase start` followed by `supabase db reset`. The regular `npm test` suite also applies the migrations in order to embedded PGlite and checks workspace/RLS behavior.
4. Add `https://nexopsflow.vercel.app/auth/callback` and `https://nexopsflow.vercel.app/reset-password` to Authentication → URL Configuration → Redirect URLs. Set Site URL to `https://nexopsflow.vercel.app`. Add the Vercel Preview callback URLs if preview sign-in is needed.
5. Create an organization and first workspace through the verified-user onboarding flow at `/onboarding/activate`; it calls the ownership-checked `create_owned_workspace` database function. To enqueue requests for an existing organization, add the signed-in user to `organization_memberships` through an authorized administrator operation. Do not grant service-role access to browser clients.
6. Copy the Supabase database connection string for the Render worker. Use a restricted worker credential with TLS as described in [render-worker.md](render-worker.md), not the database owner credential. Set the Supabase service-role key only on Render for worker operations.

## 2. Render

1. Push the root `render.yaml` to GitHub. In Render, choose **New → Blueprint**, connect `IFVERSE/NEXOpsFlow`, and choose the existing `NEXOpsFlow` web service if Render offers association. Do not create a second service for the same app.
2. Confirm the Blueprint uses Docker context `backend`, Dockerfile `backend/Dockerfile`, health check `/health`, and the Render-injected `$PORT`. The Docker command override is `python -m uvicorn workspace_api:app --host 0.0.0.0 --port $PORT --no-access-log`.
3. Set these service variables in Render (all server-side):
   - Required: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
   - Required for Examtice brief and SEO queues: `EXAMTICE_ORG_ID`.
   - Search analysis: generate a strong `NEXOPS_ANALYSIS_KEY`; the same value must be configured in Vercel.
   - Optional AI: `AI_PROVIDER=groq`, `GROQ_API_KEY`, `LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_MODEL=openai/gpt-oss-120b`; or configure `XAI_API_KEY` and `XAI_MODEL` as appropriate. Never expose provider keys to the browser.
   - Optional review crawler: `SEO_REVIEW_WORKSPACE_ID`. Optional repository publishing integration: `GITHUB_TOKEN`, `GITHUB_REPOSITORY`, `GITHUB_BRANCH`.
4. Deploy and wait for `/health` to pass. Then verify queue heartbeats through Render logs and `nexops.worker_health`; HTTP health alone does not prove a worker claimed jobs.

## 3. Vercel

1. Import `https://github.com/IFVERSE/NEXOpsFlow` as a project. Keep the Root Directory at `.` and Framework Preset as **Next.js**. Do not set a custom build command; the package scripts run the design-token check before `next build`.
2. Select Node.js **22.x** in Project Settings → General → Node.js Version.
3. Set the following environment variables for Production (and Preview/Development where those environments need Supabase):
   - Public browser configuration: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
   - Server-only worker integration: `NEXOPS_WORKER_URL=https://<your-render-service>.onrender.com`, `NEXOPS_INTELLIGENCE_URL=https://<your-render-service>.onrender.com/v1/search-analysis`, `NEXOPS_ANALYSIS_KEY` (the same secret as Render).
   - Optional: `NEXOPS_ORGANIZATION_ID`, `SEO_REVIEW_WORKSPACE_ID`, `NEXT_PUBLIC_NEXOPS_WEB_VITALS=0`.
4. Keep Supabase service-role/database-owner keys and AI-provider keys off Vercel unless a specific Next.js server action requires one. Do not add any privileged key with a `NEXT_PUBLIC_` prefix. Redeploy after changing environment variables.

## 4. Deploy with Git and CLI

Use the built-in Git CLI; GitLens Pro is unnecessary:

```powershell
git status
git add .env.example package.json package-lock.json render.yaml docs/DEPLOYMENT.md scripts/smoke-hosted.mjs
git commit -m "Document and harden hosted deployment"
git push origin main
```

Render auto-deploys commits on `main` when Blueprint auto-deploy is enabled. In Vercel, use `vercel link` once, then `vercel deploy --prod --yes`; alternatively enable GitHub deployments and let the push start a production build. Never add `.env` or `.env.local` to Git.

## 5. Smoke test

After both services are deployed, provide the authenticated browser cookie for a verified user who is an organization member and run:

```powershell
$env:NEXOPS_SMOKE_COOKIE = '<cookie header copied from your signed-in browser session>'
node scripts/smoke-hosted.mjs https://nexopsflow.vercel.app https://<your-render-service>.onrender.com
Remove-Item Env:NEXOPS_SMOKE_COOKIE
```

The script checks the frontend and Render health endpoint, submits a uniquely identified test request through the Vercel API, and polls Supabase-backed request state until the Render worker records a terminal result. It prints request status only, never the cookie. Use a non-sensitive test description; the request is persisted in the selected organization.

## Known platform constraints

- Render Free web services can sleep and can be restarted; cron-job.org pings to `/` may reduce idle sleep but do not guarantee continuous processing or free monthly hours.
- The GitHub Actions queue fallback requires repository Actions secrets. It is free within GitHub Actions usage limits and can be used without GitLens Pro.
- This machine's Node/npm/Python/Docker/network availability can limit local verification. CI and hosted build output should be reviewed when local tools are unavailable.
