# Render worker deployment

The repository stays a monorepo: the existing Next.js App Router application remains at the repository root for Vercel, and the existing Python service remains in `backend/` for Render. `render.yaml` builds the existing backend Docker image. That image serves the authenticated workspace API, the private Search Console analysis endpoint, and the database-backed background queues in one FastAPI process. Queue work is claimed from PostgreSQL with leases; it is not run with FastAPI `BackgroundTasks`, so accepted work survives a web request ending and can be retried after a process restart.

## Render setup

1. Push this repository to GitHub and create a Render Blueprint from its root `render.yaml`.
   The Blueprint's Docker Command uses Render's `$PORT` directly. If configuring a Web Service manually, leave the Docker Command override empty to use `backend/Dockerfile`; if Render requires an override, use `python -m uvicorn workspace_api:app --host 0.0.0.0 --port $PORT --no-access-log`. Do not use `${PORT:-8080}` in Render's Docker Command field: Render substitutes `$PORT` before the shell fallback is evaluated, leaving an invalid value such as `10000:-8080}`.
2. Set `NEXOPS_DATABASE_URL` to the Supabase PostgreSQL connection string intended for the worker. Use the restricted `nexops_worker` role and TLS; do not use the database owner credential. The code also accepts `DATABASE_URL` for older local setups. GitHub Actions uses the repository secret with the `NEXOPS_DATABASE_URL` name.
3. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` for the same Supabase project. Set `EXAMTICE_ORG_ID` only when the Examtice brief and SEO queues are intended to run.
4. Set `GROQ_API_KEY` if AI assisted briefs are needed. Leave it empty otherwise; deterministic brief processing remains available.
5. Deploy and wait for Render's `/health` check to pass. The service also exposes `GET /` as a minimal liveness response for uptime monitors.
6. Copy the Render service's HTTPS URL into Vercel's server-only `NEXOPS_WORKER_URL`. Set `NEXOPS_INTELLIGENCE_URL` to that URL plus `/v1/search-analysis` and set Vercel's `NEXOPS_ANALYSIS_KEY` to the same value Render generated for that key. Keep both variables server-side.

The Docker command listens on Render's injected `PORT` (and defaults to 8080 locally). The service starts the queue supervisors when a valid `NEXOPS_DATABASE_URL` or legacy `DATABASE_URL` is present. A successful HTTP health check confirms that the API is answering; it does not prove each queue has a fresh database heartbeat. Confirm queue activity from Render logs and `nexops.worker_health` after deployment. A password authentication failure means the restricted worker role password in the connection string must be reset/updated before queues can start.

## Cron-job.org keep-awake check

Create an HTTP monitor for `GET https://<your-service>.onrender.com/` every 10 to 14 minutes. A healthy response is JSON with `status: online`. Do not include credentials or submit a POST request. This is only an uptime ping; it does not execute or validate a queue job. Render currently spins down a free web service after 15 minutes without inbound traffic, takes about a minute to wake it, and grants 750 free instance hours per workspace each month. A 10-minute monitor uses about 720 hours in a 30-day month before other traffic; the hours are shared with other free web services. Render may restart free services at any time. See [Render's free service limits](https://render.com/docs/free). If the service sleeps or hits its monthly limit, the first request can be delayed or unavailable.

## Local development

From the repository root, run `python -m uvicorn workspace_api:app --app-dir backend --host 127.0.0.1 --port 8080`. Leave both worker database variables unset for API-only local work, or set one to a disposable database to run the persisted queue supervisors. Configure `NEXOPS_ANALYSIS_KEY` to exercise Search Console analysis locally.

## Current limitations

The free web service and its queue supervisors share one process and one instance. PostgreSQL is the durable queue, but worker throughput is limited to this instance. Cron pings keep the HTTP service active when delivered; they are not a durable scheduling guarantee. The GitHub Actions scheduled fallback remains available for periodic queue processing. Do not treat a successful liveness response as proof of continuous queue processing.
