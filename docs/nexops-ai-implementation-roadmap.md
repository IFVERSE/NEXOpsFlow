# NEXOps AI implementation roadmap

**Status date:** 2026-12-17
**Approach:** Milestones that extend the existing NEXOpsFlow application and deploy its existing frontend and Python services separately.

## Repository assessment

- **Frontend:** Next.js 16 App Router with the existing Studio, authenticated workspace and administration surfaces. Shared visual tokens, responsive navigation, Material Web controls, task/review components, and loading/error/empty states are already present.
- **Application backend:** Next.js server actions and API routes enforce session/workspace access and call existing services.
- **Python services:** `backend/workspace_api.py` serves the authenticated FastAPI API and Search Console analyzer. `backend/intelligence/nexops/` contains the request engine, worker, storage, SEO tooling, knowledge checks, and agent workflows. `backend/hosted_worker.py` processes hosted queues.
- **Data and authorization:** Supabase Auth and Postgres/RLS support the primary app; the intelligence engine also has Postgres/SQLite storage paths. Workspace actions and approval flows are tenant scoped.
- **AI providers:** `backend/intelligence/nexops/llm.py` supports xAI, Groq, and a generic OpenAI-compatible endpoint selected through server environment variables. A deterministic path remains available when no model is configured. Provider administration, model discovery/health checks, Ollama integration, and Gemini integration are not established by this repository review.
- **Deployment:** Vercel serves the Next.js app; Render serves the FastAPI API, analyzer, and database-backed queue supervisors. `render.yaml` describes the service, but production availability, environment values, database grants, and queue heartbeats still need owner-side deployment and verification. GitHub Actions remains a periodic fallback.
- **Existing AI-adjacent product features:** Request Centre, workflow agents, SEO optimization, content-gap analysis, competitor watch, Search Console export analysis, and knowledge checks exist in some form. Their live-service limits are documented in `docs/frontend-backend-integration.md` and `docs/execution-architecture.md`.

## Milestones

### 1. Repository assessment and sitemap review — complete

Deliverables: [Examtice sitemap review](seo-ops/examtice-sitemap-review-2026-12-15.md). The review records the 45-entry staged source versus 99-entry live sitemap, robots behavior, route-sample metadata findings, required Examtice owner decisions, and the absence of production changes.

Acceptance: evidence is reproducible; the staged XML matches its local generator; ambiguous canonical/query policy is sent to the site owner before editing or release.

### 2. Provider interface and health reporting

Build on the existing LLM client rather than creating another service. Add a small provider registry and consistent health/completion errors for currently supported providers. Add Ollama only as an opt-in local endpoint after validating loopback/private-host rules for this server-side integration. Evaluate Gemini as a separate optional adapter only after confirming its current free-tier terms and supported API. Keep secrets server-side, do not activate billing, and keep deterministic core workflows usable without an AI key.

Admin configuration should select among available configured providers without displaying secrets. Health checks should report availability and model identity, not send customer content. Add rate-limit/backoff behavior and tests for timeouts, invalid keys, malformed model output, and provider throttling.

### 3. Central NEXOps AI assistant and project context

Integrate assistant requests into the existing AgentPanel and authenticated Python request APIs. Start with read-only, workspace-scoped context from tasks, workflow runs, approvals, deliverables, and documented product guides. Provide next-action recommendations with source records and clearly separate AI suggestions from recorded outcomes. Persist conversations or project memory only after a tenant-scoped schema, RLS policies, retention rules, and user controls are reviewed.

### 4. Project intelligence and notifications

Derive pending-work summaries from existing authorized task/run data. Add deduplicated, dismissible reminders with preferences and links to the source task. Avoid duplicate schedulers: use the existing durable queue and audit model. Show freshness timestamps and unavailable states when the worker or data source has not been verified.

### 5. Creative Studio MVP

Add a workspace-scoped content-project model and editor using existing UI tokens and form patterns. Start with draft, outline, rewrite, proofreading, and Markdown/TXT/HTML export. Reuse existing AI and approval boundaries. Add autosave and revision history only with RLS, conflict handling, clear unsaved/error states, and owner/reviewer rules. Do not claim image/video generation or publish directly to a CMS.

### 6. Developer IDE MVP

Start with a browser editor for explicitly uploaded or created workspace text files, syntax highlighting, search, save, and download. Store files in Supabase Storage or a scoped workspace table with explicit size/type limits and ownership policies. Do not expose a host filesystem or arbitrary shell. Offer AI explanations and patches as suggestions. Add GitHub integration later through narrowly scoped OAuth permissions and reviewable pull requests; push/merge require separate user authorization.

### 7. Automation Robot

Reuse the existing task queue for scheduled reminders, website availability checks, file validation, and approved SEO checks. Every automation needs an owner, workspace scope, schedule, pause control, run history, deduplication key, timeout, and audit event. Sensitive actions stop at an approval gate. Do not advertise continuous schedules until a worker heartbeat and queue processing are operationally verified.

### 8. AI Playground

Implement safe, non-executing utilities first: prompt comparison, JSON validation, API request preview with credential masking, and HTML/CSS preview in a sandboxed frame. Code execution requires a separate disposable sandbox with network, CPU, memory, time, and filesystem limits; never execute user code inside the Next.js or production Python worker process.

### 9. End-to-end quality and release

Test provider failures and no-key paths, workspace isolation, RLS, approvals, storage limits, worker leases, notification deduplication, and browser behavior. Run local CI/build and protected deployment checks. Confirm migration status and runtime configuration through read-only checks. Prepare a commit diff and deployment target for review; do not push, merge, or deploy without explicit approval.

## Current blockers and boundaries

- Examtice staging does not include the production source application, so its page templates and query-ID semantics cannot be safely modified here.
- The new provider connections must remain optional; this roadmap does not authorize billing or paid API use.
- Database role/password and worker health verification remain separate operational steps. Do not use an administrator database role to bypass missing worker grants.
- Persistent project context, a creative-project schema, file IDE storage, and scheduled automation require schema and access-policy decisions before they store tenant data.
- No production publish, GitHub push, merge, or deployment is included in these milestones without separate approval.
