# Deployment

NEXOpsFlow deploys from one repository: the Next.js app at the repository root can run on Netlify (recommended free alternative when Vercel's deployment quota is exhausted) or Vercel; `backend/` runs as a Docker web service on Render; PostgreSQL and Auth are in Supabase. GitHub Actions, Netlify Free, Render Free and Supabase Free can support low-volume development and previews within their quotas. GitLens Pro is not required.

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

   This includes the idempotent Examtice default-site seed. It creates the canonical `www.examtice.com` asset only if it is missing, leaves it unverified, and does not grant ownership. Keep owner-only scans and edits disabled until an Engineering workspace admin completes the existing DNS verification flow.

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
   - Optional hosted model calls: set `LLM_PROVIDER=groq`, `GROQ_API_KEY`, `LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_MODEL=openai/gpt-oss-120b`, and explicitly set `LLM_ALLOW_PAID=1`. Despite its legacy name, `LLM_ALLOW_PAID` is a second opt-in for hosted calls; it does not select a paid plan or make a provider free. Keep Groq on its no-card free plan and leave the flag at `0` when no hosted model is needed. The deterministic SEO checks work with the model disabled. Never expose provider keys to the browser.
   - Optional review crawler: `SEO_REVIEW_WORKSPACE_ID`. Optional repository publishing integration: `GITHUB_TOKEN`, `GITHUB_REPOSITORY`, `GITHUB_BRANCH`.
   - Anonymous public scanner: `NEXOPS_TURNSTILE_SECRET_KEY` is required and must be the secret for the Turnstile site key configured on Vercel. Without it, the scan endpoint returns 503. The scan queue is stored in `nexops.public_scans`, outside tenant/workspace tables; results and downloads expire after 24 hours. The free worker scans up to 10 pages and never enables browser rendering.
4. Deploy and wait for `/health` to pass. A separate lightweight heartbeat thread updates `nexops.worker_health` during long jobs. Verify the timestamp and recorded job history; HTTP health alone does not prove a worker claimed jobs.

## 3. Netlify (free alternative to Vercel)

Use this when Vercel returns `api-deployments-free-per-day`. The root `netlify.toml` keeps the existing Next.js build command and lets Netlify's framework detection install and maintain its Next.js adapter automatically. Do not add a second hand-pinned Next.js plugin unless Netlify's build logs specifically require it.

1. Create a Netlify account on the Free plan and choose **Add new project → Import an existing project → GitHub**. Authorize the account to access `IFVERSE/NEXOpsFlow`.
2. Select the repository and the `feat/netlify-free-hosting` branch for the first validation deploy. Keep the base directory at the repository root. Netlify reads `netlify.toml`; expected build command is `npm run build`, Node.js is 22, and Next.js is served through Netlify's maintained adapter. Do not use a static export: NEXOpsFlow needs server rendering, route handlers, auth callbacks and API endpoints.
3. Add these environment variables in the Netlify site's environment-variable settings. Keep secrets as secret values and never prefix them with `NEXT_PUBLIC_`:
   - Browser-visible Supabase config: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
   - Server-only worker config: `NEXOPS_WORKER_URL`, `NEXOPS_INTELLIGENCE_URL`, `NEXOPS_ANALYSIS_KEY` (must exactly match the Render worker value).
   - Optional: `NEXOPS_ORGANIZATION_ID`, `SEO_REVIEW_WORKSPACE_ID`, `NEXT_PUBLIC_NEXOPS_WEB_VITALS=0`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
   - Only if the public Supabase variables are intentionally absent: `NEXOPS_SUPABASE_URL`, `NEXOPS_SUPABASE_PUBLISHABLE_KEY`.
   - Keep `NEXOPS_LOCAL_EXECUTION=0`. Do not add the Supabase service-role key, database owner URL, Render database credentials, or AI provider secrets to the frontend.
4. After the first successful deploy, copy the exact `*.netlify.app` URL. In Supabase → Authentication → URL Configuration, add `https://<site>.netlify.app/auth/callback` and `https://<site>.netlify.app/reset-password` to Redirect URLs. Set the Site URL to the chosen canonical host only when ready to switch sign-in links. Add the Netlify hostname to the Cloudflare Turnstile widget's allowed hostnames if public scanning is enabled.
5. Run the authenticated smoke test below against the Netlify URL and existing Render worker. Confirm sign-in, refresh/session persistence, Request Centre submission, workflow completion, file upload/download, public scan challenge and direct navigation to nested routes before changing the production custom domain.
6. Once validated, connect the intended production domain in Netlify and update Supabase Auth redirect allowlists and Turnstile hostnames. Keep the Vercel project and deployment configuration intact as a rollback path.

Netlify Free currently includes 300 credits per month with a hard limit; projects pause when credits run out. It allows commercial use, but the Free plan has one concurrent build and does not include shared team environment variables or the paid-plan secret-detection feature. For a company team, restrict Netlify dashboard access and manage secret values carefully. This is a low-volume alternative, not an unlimited hosting guarantee.

## 4. Vercel (existing option)


1. Import `https://github.com/IFVERSE/NEXOpsFlow` as a project. Keep the Root Directory at `.` and Framework Preset as **Next.js**. Do not set a custom build command; the package scripts run the design-token check before `next build`.
2. Select Node.js **22.x** in Project Settings → General → Node.js Version.
3. Set the following environment variables for Production (and Preview/Development where those environments need Supabase):
   - Public browser configuration: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
   - Server-only worker integration: `NEXOPS_WORKER_URL=https://<your-render-service>.onrender.com`, `NEXOPS_INTELLIGENCE_URL=https://<your-render-service>.onrender.com/v1/search-analysis`, `NEXOPS_ANALYSIS_KEY` (the same secret as Render).
   - Optional: `NEXOPS_ORGANIZATION_ID`, `SEO_REVIEW_WORKSPACE_ID`, `NEXT_PUBLIC_NEXOPS_WEB_VITALS=0`.
   - Public scan: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (site key only; it is public by design). Configure its allowed hostnames for the production and preview domains you will actually use. Do not put the Turnstile secret in Vercel's public variables.
4. Keep Supabase service-role/database-owner keys and AI-provider keys off Vercel unless a specific Next.js server action requires one. Do not add any privileged key with a `NEXT_PUBLIC_` prefix. Redeploy after changing environment variables.

## 5. Deploy with Git and CLI

Use the built-in Git CLI; GitLens Pro is unnecessary:

```powershell
git status
git add .env.example package.json package-lock.json render.yaml docs/DEPLOYMENT.md scripts/smoke-hosted.mjs
git commit -m "Document and harden hosted deployment"
git push origin main
```

Render auto-deploys commits on `main` when Blueprint auto-deploy is enabled. In Vercel, use `vercel link` once, then `vercel deploy --prod --yes`; alternatively enable GitHub deployments and let the push start a production build. Never add `.env` or `.env.local` to Git.

## 6. Smoke test

After both services are deployed, provide the authenticated browser cookie for a verified user who is an organization member and run:

```powershell
$env:NEXOPS_SMOKE_COOKIE = '<cookie header copied from your signed-in browser session>'
node scripts/smoke-hosted.mjs https://nexopsflow.vercel.app https://<your-render-service>.onrender.com
Remove-Item Env:NEXOPS_SMOKE_COOKIE
```

The script checks the frontend and Render health endpoint, submits a uniquely identified test request through the Vercel API, and polls Supabase-backed request state until the Render worker records a terminal result. It prints request status only, never the cookie. Use a non-sensitive test description; the request is persisted in the selected organization.

## Public scan API and file exports

- The anonymous endpoints are described in [public-scan-openapi.yaml](public-scan-openapi.yaml): `POST /api/public/v1/scans`, `GET /api/public/v1/scans/{token}`, its SSE `/events` route, and per-file downloads.
- A scan requires a successful Turnstile verification, allows 3 counted scans per IP per hour and 250 counted scans per UTC day, and permits one active scan per hostname. A recent identical URL result is reused for 30 minutes without consuming those counts. Results are retained for 24 hours behind a random token whose hash alone is stored.
- The crawler rejects private/reserved IPs, resolves and pins each connection, rechecks every redirect, respects `robots.txt`, and times out after 120 seconds. `Pagespeed Insights` and real-user Core Web Vitals are not inferred: response times are measured by the scanner; CWV says unavailable until authorized Google data is configured.
- Generated downloads include `sitemap.xml`, `robots.txt`, canonical-tag snippets, metadata, JSON-LD, `llms.txt`, and a review report. `sitemap.xml` uses discovered sitemap URLs when present; otherwise it is an explicitly partial sample from at most 10 scanned pages. The generated robots file carries forward observed crawl directives, but must still be reviewed before a site owner applies it. NEXOpsFlow never publishes generated files.
- Render Free sleeps after 15 idle minutes and may take about a minute to wake. The first request should queue work; the UI displays that wait. Render documents free instances as preview/testing infrastructure and warns against production use, so keep this path low-volume and read-only.

## Commercial launch hosting

Vercel Hobby is limited to personal, non-commercial use under its current Terms. The frontend remains portable; before operating as a business, Netlify Free is a no-card option that explicitly permits commercial projects and documents support for Next.js App Router, Route Handlers and Server Actions. Its current allowance is 300 monthly credits and projects pause when credits run out. This repository has not been deployed on Netlify; verify its current credits and run the full authenticated workflow there before switching production. See [Netlify Free plan](https://www.netlify.com/blog/introducing-netlify-free-plan/) and [Next.js support](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/).

## Known platform constraints

- Render Free web services can sleep and can be restarted; cron-job.org pings to `/` may reduce idle sleep but do not guarantee continuous processing or free monthly hours.
- The GitHub Actions queue fallback requires repository Actions secrets. It is free within GitHub Actions usage limits and can be used without GitLens Pro.
- This machine's Node/npm/Python/Docker/network availability can limit local verification. CI and hosted build output should be reviewed when local tools are unavailable.
