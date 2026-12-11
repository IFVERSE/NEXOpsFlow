# NEXOpsFlow

NEXOpsFlow turns operational requests into tracked workflows and deliverables. The current implementation includes a Next.js dashboard, a Python tool registry and workflow engine, and Supabase-backed request intake.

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

Follow the [hosted request intake setup](docs/frontend-backend-integration.md#hosted-request-intake) to apply the migrations, provision an organization member, and configure the environment variables from [.env.example](.env.example). Hosted requests stay queued until a Python worker is connected.

The [frontend-to-backend integration map](docs/frontend-backend-integration.md) documents the API contracts, permissions, and current status of each screen.
