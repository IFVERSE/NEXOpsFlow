# NEXOpsFlow

NEXOpsFlow is an operational execution platform built by IRIS. It turns requests into workflow runs, records what each step did, and produces deliverables for the people who need them. Workspaces bring together the runs, decisions, and human actions a team is authorized to handle.

The request-brief workflow executes locally through Python or through the [hosted workers](docs/worker-queue-operations.md). Start a hosted request title with `AI:` to send the description to Groq for a suggested plan. Omit sensitive information. See the [execution architecture](docs/execution-architecture.md).

## Deployment

The Next.js app deploys from the repository root to Vercel. The existing FastAPI API, analyzer, and persisted queue workers deploy to Render using [`render.yaml`](render.yaml). Configure the server-side environment values and uptime check using the [Render deployment guide](docs/render-worker.md). The root `/` endpoint is a liveness check; verify queue activity separately from worker heartbeats.

## Standalone SEO CLI

Install the [read-only SEO CLI](docs/seo-ops/cli.md) with `python -m pip install -e backend/intelligence` in a Python 3.11+ virtual environment. Run `nexops-seo config validate` from the repository root. It reuses the Python crawler and diagnostics without starting Next.js or a worker.

## Run locally

Install the Node.js dependencies with `npm.cmd ci` in PowerShell. Use a Node.js version supported by the installed Next.js package and Python 3.12 or later.

Start the Python execution service from the repository root.

```powershell
python -m backend.server
```

In another terminal, start Next.js.

```powershell
$env:NEXOPS_LOCAL_EXECUTION = '1'
npm.cmd run dev -- --hostname 127.0.0.1
```

Open [Request Centre](http://127.0.0.1:3000/#requests) to run the request brief workflow. The local service records execution history in SQLite. The dashboard and workspace screens use labeled demo data.

## Connect Supabase

Follow the [hosted request intake setup](docs/frontend-backend-integration.md#hosted-request-intake) to apply the migrations, provision an organization member, and configure the environment variables from [.env.example](.env.example). The Render worker claims queued briefs for the configured organization.

The [frontend-to-backend integration map](docs/frontend-backend-integration.md) documents the API contracts, permissions, and current status of each screen.

## Design kit checks

Run `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test`, and `npm.cmd run build`. The test suite validates the token and workspace specs and runs the migrations and permission checks in embedded PostgreSQL.

Run `npx.cmd playwright install chromium` once, then `npm.cmd run test:e2e`. The browser tests start a loopback-only fixture backed by embedded PostgreSQL. Set `NEXOPS_TEST_CHROMIUM` in the shell to use an installed Chromium executable. Run `npm.cmd run test:local` to verify the Python executor through the Next.js Request Centre API. Set `NEXOPS_TEST_PYTHON` if Python is installed outside PATH.

See the [design kit reconciliation](docs/design-kit/RECONCILIATION.md) for the integration decisions and [verification](docs/design-kit/VERIFICATION.md) for test results and screenshots.

See the [interaction performance baseline](docs/performance/BASELINE.md) and [interaction patterns](docs/performance/PATTERNS.md) for browser profiling commands and UI conventions.
