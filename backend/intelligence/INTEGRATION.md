# NEXOpsFlow search analysis

The Next.js application owns login, authorization and navigation. Run only `search_service:app` for this integration. The supplied standalone engine, HTML clients, separate admin accounts and SQL schema remain isolated. The supplied README describes that independent environment. Its migrations are outside the Supabase migration path.

## Local development

From the repository root in PowerShell, install dependencies once and start the two processes with one temporary server key.

```powershell
uv venv .nexops/intelligence --python 3.13
uv pip install --python .nexops/intelligence/Scripts/python.exe -r backend/intelligence/requirements.txt
.nexops/intelligence/Scripts/python.exe backend/intelligence/dev_search.py
```

Sign in as a Super Admin and open Administration → Search analysis. For a full diagnostic, ZIP the dated Search Console export folders while preserving their names and include the sitemap XML source (the supplied `sitemap.txt.txt` is accepted). Upload the ZIP: up to 512 KiB compressed, 8 MiB expanded, 80 files and 10,000 rows per CSV. The analyzer holds the archive in memory and returns aggregates; the service itself stores nothing (the Next.js app saves them, see below). It separately reports queries and pages, flags queries with at least 30 impressions and positions 4–15, and pages with at least 100 impressions and positions 4–15. Low CTR is shown descriptively below 1%; this is a review filter, not a promised uplift. Sitemap paths normalize apex and `www` hosts. Coverage/CWV/crawl data are aggregated when their export tables are recognized. Operator observations are not accepted or counted as verified GSC data.

The report explicitly labels the input as an uploaded, unverified snapshot. Query exports and page exports remain separate; no query-to-page relation is inferred. The AI/generative-search export stays labeled as filtered data, not property-wide visibility. The sitemap comparison detects pages absent from the uploaded sitemap path set, not current index state. Coverage summary files without URL-level rows cannot be joined to individual pages. No trend velocity, competition-ease, universal weighted score, live index status, or click-gain promise is manufactured.

The NEXOpsFlow admin now persists each attempted analysis and its exact source file in `public.analysis_runs` and `public.analysis_exports`. The authenticated Next.js server uses the existing publishable-key Supabase session; forced RLS binds rows to their owner, and insert/update policies additionally require the existing `super_admin` role. The app records a run before calling the analyzer, keeps failed attempts visible, and only marks valid reports successful. Uploads are limited to 512 KiB, stored as CSV UTF-8 or ZIP base64 with SHA-256 and byte-size checks, and can be downloaded through an authenticated owner-checked route. No service-role credential is used in the browser or this flow. Apply `supabase/migrations/20261214133000_search_analysis_persistence.sql` to the project before enabling the persistence UI.

The same deterministic analyzer is available locally. From the repository root:

```powershell
.venv\Scripts\python.exe backend\intelligence\analyze_gsc_bundle.py C:\path\to\examtice-gsc-exports.zip
```

The JSON report is printed to stdout; no source export or report is written to the repository. The service accepts `POST /v1/search-analysis` with `Content-Type: application/zip` (or the explicit alias `POST /v1/search-analysis/bundle`), authenticated by the existing server-only `NEXOPS_ANALYSIS_KEY`.

For Vercel, `vercel.json` deploys the Next.js app and this stateless FastAPI analyzer as the `app` and `intelligence` services. The `app` service binds to `intelligence` through the Vercel-injected `NEXOPS_INTELLIGENCE_URL`; do not create that variable manually. The admin UI calls this private binding. For compatibility with the existing integration, only `POST /api/search-analysis` and `POST /api/search-analysis/bundle` are also routed publicly to FastAPI; both require the server-only bearer key. Other analyzer paths remain private. Configure `NEXOPS_ANALYSIS_KEY` as a server-only secret available to both services; use the same random ASCII value of at least 32 characters for the app's bearer request and the analyzer's check. For local development or a separately hosted analyzer, `NEXOPS_ANALYSIS_URL` remains a supported server-only base URL. The background operations worker remains on its existing hosted worker and is not included in this request/response service. No database, crawler, Supabase key or model credentials are needed by this endpoint.

## Production

Vercel routes the legacy `https://nexopsflow.vercel.app/api/search-analysis` endpoint and its `/bundle` alias to the FastAPI service; the application itself uses the internal service binding. Set `NEXOPS_ANALYSIS_KEY` as a server-only Vercel environment variable. The private Supabase migration `20261213031142_intelligence_storage.sql` provisions docs, events, jobs and members with forced row-level security. It creates no worker login and grants no browser access. Search analysis does not require this storage. Do not point the standalone test suite at production.

## Verification

Run `.nexops/intelligence/Scripts/python.exe backend/intelligence/dev_search.py --test` from the repository root to test the real Python service through Next.js with local fixture accounts and Chromium.

From this directory run `../../.nexops/intelligence/Scripts/python.exe -m pytest -q -p no:cacheprovider`. For rendering tests, install Playwright Chromium or set `NEXOPS_TEST_CHROMIUM` to a local Chrome executable. Optional PostgreSQL fixtures drop the entire nexops schema. Use only an isolated disposable database ending in `_test` with separate test owner and application URLs and explicit `NEXOPS_RESET_TEST_SCHEMA=1`.
