# Render worker deployment

The repository stays a monorepo: the existing Next.js App Router application remains at the repository root for Vercel, and the existing Python service remains in `backend/` for Render. `render.yaml` builds the existing backend Docker image. That image serves the authenticated workspace API, the private Search Console analysis endpoint, and the database-backed background queues in one FastAPI process. Queue work is claimed from PostgreSQL with leases; it is not run with FastAPI `BackgroundTasks`, so accepted work survives a web request ending and can be retried after a process restart.

## Render setup

1. Push this repository to GitHub and create a Render Blueprint from its root `render.yaml`.
   The Blueprint's Docker Command uses Render's `$PORT` directly. If configuring a Web Service manually, leave the Docker Command override empty to use `backend/Dockerfile`; if Render requires an override, use `python -m uvicorn workspace_api:app --host 0.0.0.0 --port $PORT --no-access-log`. Do not use `${PORT:-8080}` in Render's Docker Command field: Render substitutes `$PORT` before the shell fallback is evaluated, leaving an invalid value such as `10000:-8080}`.
2. Set `NEXOPS_DATABASE_URL` to the Supabase session-pooler connection string for the dedicated `nexops_render_worker` login, using TLS. The login inherits only the grants assigned to `nexops_worker`; do not use the database owner credential. GitHub Actions can keep its own restricted login through the repository secret with the `NEXOPS_DATABASE_URL` name.
3. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` for the same Supabase project. Set `EXAMTICE_ORG_ID` only when the Examtice brief and SEO queues are intended to run.
4. Set `GROQ_API_KEY` if AI assisted briefs are needed. Leave it empty otherwise; deterministic brief processing remains available.
5. Deploy and wait for Render's `/health` check to pass. The service also exposes `GET /` as a minimal liveness response for uptime monitors.
6. Copy the Render service's HTTPS URL into Vercel's server-only `NEXOPS_WORKER_URL`. Set `NEXOPS_INTELLIGENCE_URL` to that URL plus `/v1/search-analysis` and set Vercel's `NEXOPS_ANALYSIS_KEY` to the same value Render generated for that key. Keep both variables server-side.

The Docker command listens on Render's injected `PORT` (and defaults to 8080 locally). FastAPI always starts the supervisor so missing or invalid database configuration is visible as a degraded worker instead of an empty worker map. `GET /health` is a liveness check and reports process-local worker states, poll times, heartbeat times, supervisor state, and sanitized connection diagnostics. `GET /ready` returns 200 only after each configured queue worker has connected to PostgreSQL and entered its polling loop; it returns 503 while startup, database connectivity, or worker readiness is unverified. Render's configured health check remains `/health`, so a database outage does not make the process liveness check look like a process crash. Confirm durable activity from Render logs and fresh `nexops.worker_health` timestamps after deployment; HTTP liveness alone is insufficient. The worker uses the Supabase shared session pooler on port 5432, with username format `nexops_render_worker.<project-ref>`.

## Cron-job.org keep-awake check

Create an HTTP monitor for `GET https://<your-service>.onrender.com/` every 10 to 14 minutes. A healthy response is JSON with `status: online`. Do not include credentials or submit a POST request. This is only an uptime ping; it does not execute or validate a queue job. Render currently spins down a free web service after 15 minutes without inbound traffic, takes about a minute to wake it, and grants 750 free instance hours per workspace each month. A 10-minute monitor uses about 720 hours in a 30-day month before other traffic; the hours are shared with other free web services. Render may restart free services at any time. See [Render's free service limits](https://render.com/docs/free). If the service sleeps or hits its monthly limit, the first request can be delayed or unavailable.

## Local development

This remains a monorepo: run both commands from the repository root in separate PowerShell terminals. Do not `cd frontend` (there is no separate frontend package).

**Terminal 1 — Python API and agent queues**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend\worker-requirements.txt
python -m uvicorn workspace_api:app --app-dir backend --host 127.0.0.1 --port 8080 --reload
```

Without `NEXOPS_DATABASE_URL` or `DATABASE_URL`, FastAPI serves the authenticated API but the durable PostgreSQL queues do not start. To process local queue jobs, provide a disposable Supabase PostgreSQL connection and the matching Supabase settings through environment variables; never use production owner credentials for local experiments. The worker starts the intelligence queue with the database URL, and starts Examtice SEO/brief loops when `EXAMTICE_ORG_ID` is configured.

**Terminal 2 — Next.js frontend**

```powershell
npm.cmd run dev
```

Set the local `.env.local` server-only `NEXOPS_WORKER_URL=http://127.0.0.1:8080` for the frontend to call this API. Keep Supabase service-role and database credentials out of `NEXT_PUBLIC_*` variables and out of browser code. Open `http://localhost:3000`.

**Optional AI provider**

For local runs started from the repository root, the Python service loads the root `.env`. Hosted APIs are disabled by default, even when credentials are present. To opt in, set `LLM_ALLOW_PAID=1` and choose `LLM_PROVIDER=groq` with `GROQ_API_KEY` for Groq, or `LLM_PROVIDER=xai` with `XAI_API_KEY` and optional `XAI_MODEL` for xAI Grok. These are separate providers and credentials. A model can propose draft content and observations; Python workers still claim jobs, run tools, retry eligible work, persist results, and enforce approvals. Hosted API calls may incur charges and are not required for queue operation. Leave `LLM_ALLOW_PAID=0` for zero API spend.

For a no-provider-cost local model, install and run Ollama on the same computer as the Python API, pull a model, and set `LLM_PROVIDER=ollama` and `LLM_MODEL` to that installed model. The default endpoint is `http://127.0.0.1:11434/v1`; no API key is used. Ollama exposes the OpenAI-compatible chat-completions endpoint used by the existing client ([Ollama API compatibility](https://github.com/ollama/ollama/blob/main/docs/api/openai-compatibility.mdx)). This local endpoint is for local development only: a hosted Render service cannot reach Ollama on your personal computer. Leave the provider unset for deterministic, zero-API-cost hosted processing.

For an in-memory/local development workflow without Supabase, use the existing repository-level Studio execution mode documented in [frontend/backend integration](frontend-backend-integration.md). It does not exercise the durable hosted PostgreSQL queues. Configure `NEXOPS_ANALYSIS_KEY` separately only when testing the private Search Console analysis endpoint.

## Current limitations

The free web service and its queue supervisors share one process and one instance. PostgreSQL is the durable queue, but worker throughput is limited to this instance. Cron pings keep the HTTP service active when delivered; they are not a durable scheduling guarantee. The GitHub Actions scheduled fallback remains available for periodic queue processing. Do not treat a successful liveness response as proof of continuous queue processing.
