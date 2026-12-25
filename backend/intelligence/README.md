# NEXOpsFlow Engine 4.1 (Python)

The orchestration and intelligence service behind NEXOpsFlow. Request -> plan -> execute -> approve -> verify -> report.

## Run
    python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    python -m pytest -q
    python -m nexops serve                                # Studio at http://127.0.0.1:8000
    python -m nexops audit https://your-site.com --pages 30 --csv gsc.csv

Environment variables are listed in `.env.example` (export them; the file is not auto-loaded).

## What is inside
| Part | File | Status |
|---|---|---|
| Postgres/SQLite storage, job queue, workers | store.py, worker.py | Implemented, tested on Postgres 16 |
| Supabase sign-in, organisation isolation | auth.py, schema.sql | Implemented; not tried on a live project |
| JavaScript rendering | seo/render.py | Implemented, tested on local pages |
| Calibration from your data | calibration.py | Implemented, tested on sample data |
| Parallel DAG engine, retries, resume, cancel | orchestrator.py | Implemented, tested |
| Hash-bound approvals, roles, hash-chained audit | orchestrator.py, store.py | Implemented, tested |
| Agents: intake, research, technical SEO, keywords, planning, content, QA, reporting | agents.py | Implemented (rule-based) |
| Assistant chat | engine.py | Implemented; richer with a model key |
| Crawler, diagnostics, fix drafts, before/after verification | seo/ | Implemented, tested on local sites |
| Keyword opportunities, clustering, cannibalisation | seo/keywords.py | Implemented; needs your Search Console CSV |
| Dated SEO rules and changelog watcher | knowledge.py | Implemented; watcher not tested against the live page |
| PageSpeed Insights | seo/pagespeed.py | Awaiting live test (network blocked in build environment) |
| LLM provider | llm.py | Awaiting integration (no key) |
| Search Console OAuth, GA4, GitHub PRs, deployment | - | Not implemented |
| Scheduled monitoring, notifications | - | Not implemented |

## Connecting the Next.js app
Call this service from Next.js **server** code only, sending the signed-in user's `Authorization: Bearer <access token>` and `X-Org-Id`
(or `X-API-Key` for service jobs; never put that key in the browser).
Key endpoints: `POST /api/requests`, `GET /api/requests/{id}`, `/questions/{qid}`, `POST /api/approvals/{id}`,
`/tasks/{key}/complete`, `POST /api/chat`. Interactive API docs: `/docs`.

## Production setup

**1. Postgres (several workers).** Create the schema with an owner connection, then a restricted login:

    DATABASE_ADMIN_URL=postgresql://owner:...@host/db python -m nexops migrate
    psql "$DATABASE_ADMIN_URL" -c "CREATE ROLE nexops_app LOGIN PASSWORD 'choose-one'"
    DATABASE_ADMIN_URL=... python -m nexops migrate          # second run grants the new role
    export DATABASE_URL=postgresql://nexops_app:choose-one@host/db

Do not run the app as Supabase's `postgres` user: it bypasses row level security.
The API runs one built-in worker; add more with `python -m nexops worker`
(set `NEXOPS_EMBEDDED_WORKER=0` to keep the API process free).

**2. Supabase sign-in.** Set `SUPABASE_URL` and `SUPABASE_ANON_KEY`, then add each user (UUID from Supabase Auth):

    python -m nexops member acme <user-uuid> admin

**3. JavaScript rendering.** `pip install playwright && python -m playwright install --with-deps chromium`.
Without it the crawler still works and records that rendering was unavailable. Chromium needs a few hundred MB
of memory, so check your host's limit.

**4. Learned weights.** In Studio, open "Search data and learned weights" and upload a Search Console export
with its period end date (include the page column). Repeat after fixes are verified.

## Admin panel (`/admin`)
Seed the super admin, either way:

    python -m nexops seed-admin you@example.com                              # prompts for a password
    SUPERADMIN_EMAIL=you@example.com SUPERADMIN_PASSWORD='12+ characters' python -m nexops serve

Sign in at `/admin`; you must change that password on first use. Only the super admin sees **Admins**, where
access is granted (a temporary password is shown once; send it privately), reset or revoked. Granted admins
manage requests, members, settings and the audit log but cannot grant access. Studio keys and Studio users
cannot open the panel. Locked out? Run `seed-admin` again on the server.
Serve it over HTTPS. No two-factor sign-in or emailed invites yet.

## Tests
    python -m pytest -q
    # also exercise Postgres (use an EMPTY test database; its nexops schema is dropped):
    TEST_DATABASE_ADMIN_URL=... TEST_DATABASE_URL=... python -m pytest -q

## Remaining limits
* Learned values need data. The click curve leans on a prior until a position has about 500 impressions.
  Fix impact needs 5+ fixed pages, 3+ untouched pages and exports on both sides, and is correlation, not proof.
  Severity weights are your choice (`PUT /api/settings`); they are not learned.
* The queue is at-least-once: a task interrupted by a crash runs again.
* Rendering covers pages that look empty without JavaScript (up to 30 per crawl), not clicks or infinite scroll.
* Studio sign-in does not refresh expired tokens; sign in again. Members are added in the admin panel or by command line.
* Supabase sign-in is tested with locally generated keys, not against a live project.
