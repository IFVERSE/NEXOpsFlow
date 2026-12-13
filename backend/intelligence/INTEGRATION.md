# NEXOpsFlow search analysis

The Next.js application owns login, authorization and navigation. Run only `search_service:app` for this integration. The supplied standalone engine, HTML clients, separate admin accounts and SQL schema remain isolated. The supplied README describes that independent environment. Its migrations are outside the Supabase migration path.

## Local development

From the repository root in PowerShell, install dependencies once and start the two processes with one temporary server key.

```powershell
uv venv .nexops/intelligence --python 3.13
uv pip install --python .nexops/intelligence/Scripts/python.exe -r backend/intelligence/requirements.txt
.nexops/intelligence/Scripts/python.exe backend/intelligence/dev_search.py
```

Sign in as a Super Admin and open Administration → Search analysis. Upload a CSV containing Query, Clicks, Impressions and Position, optionally Page. Use UTF-8, at most 5,000 data rows and 512 KiB. The service computes a report in memory. Click gains are estimates. Query groups use token overlap and competing pages each account for at least 10% of query impressions.

For hosting, run `python -m uvicorn search_service:app` from this directory behind HTTPS. Set a dedicated random ASCII `NEXOPS_ANALYSIS_KEY` of at least 32 characters in both server environments and set `NEXOPS_ANALYSIS_URL` to the service origin in Next.js. Keep these server-only. No database, crawler, Supabase key or model credentials are needed by this endpoint.

## Production

Vercel uses `api/search-analysis.py` and the root Python requirements. Set the server-only URL to `https://nexopsflow.vercel.app/api/search-analysis`. The private Supabase migration `20261213031142_intelligence_storage.sql` provisions docs, events, jobs and members with forced row-level security. It creates no worker login and grants no browser access. Search analysis does not require this storage. Do not point the standalone test suite at production.

## Verification

Run `.nexops/intelligence/Scripts/python.exe backend/intelligence/dev_search.py --test` from the repository root to test the real Python service through Next.js with local fixture accounts and Chromium.

From this directory run `../../.nexops/intelligence/Scripts/python.exe -m pytest -q -p no:cacheprovider`. For rendering tests, install Playwright Chromium or set `NEXOPS_TEST_CHROMIUM` to a local Chrome executable. Optional PostgreSQL fixtures drop the entire nexops schema. Use only an isolated disposable database ending in `_test` with separate test owner and application URLs and explicit `NEXOPS_RESET_TEST_SCHEMA=1`.
