# NEXOpsFlow frontend and backend integration

The conceptual architecture supplies lifecycle and governance requirements. The SVG and its accompanying design spec guide the UI. The Examtice deployment and visual workflow examples are reference material. The implementation keeps the Next.js shell, Inter, local design tokens, glass panels, status chips, icon assets, responsive sidebar and mobile bottom navigation.

The [execution architecture](execution-architecture.md) defines the current product direction and the delivery sequence. This map records existing routes and contracts, including the earlier interface proposals.

## Frontend assessment and integration map

The sign-in screen previously lacked registration and a dedicated admin entry. /sign-up posts matching passwords to /api/v1/session and Supabase Auth. Display confirmation instructions, a validation message or a retry prompt. Allowlist https://nexopsflow.vercel.app/sign-in for email confirmation. Users sign in after verification. Registration grants no organization membership or elevated role. /admin sends guests to /sign-in?mode=admin. Verified Super Admin sessions open the directory. Other users see an access notice with workspace and sign-out actions. Studio and live platform headers POST sign-out for the current session.

Sign-in previously required a password with no self-service recovery. The responsive /reset-password panel requests recovery through POST /api/v1/session and shows a neutral email confirmation. Allowlist https://nexopsflow.vercel.app/reset-password in Supabase Auth. Open links in the requesting browser for PKCE. The reset form validates matching passwords before exchanging the code and calling Auth updateUser. Expired links return to recovery. Successful login or reset checks user_roles under RLS and routes super admins to /admin, others to the Request Centre. No Python service handles credentials.

The existing responsive dashboard and Request Centre use shared cards and Supabase sessions, but the operations API does not expose SEO jobs. The separate /admin review screen checks user_roles after Proxy refresh. It reads the latest 30 jobs and technical_files through RLS, refreshes on Realtime events or polling, and uses approve_seo for explicit approval. The Python worker claims queued jobs. Loading, empty, query failure, approval pending and recorded statuses are shown. Worker heartbeat remains unimplemented. The default /admin tab uses admin_directory and admin_set_member for organization admins who also have the super_admin role. Show member totals, role changes, protected accounts, empty states, loading and retry feedback. Add verified accounts by email. Membership changes are audited in member_changes. No Python service participates in membership management.

At the start of this work, Next.js had two page routes, `/` and `/sign-in`. The dashboard used hash navigation inside the client shell, including keyboard command search and dialogs. The task and administration views stored changes under `nexopsflow-workspace-v1` in localStorage. React and Next.js are the UI dependencies. The stylesheet implements a full sidebar at 1280px and above, an icon rail from 768px through 1279px, and bottom navigation on smaller screens. The task board switches to stacked mobile cards. No frontend API calls or verified sign-in were present.

The active contract is `/api/v1/operations`. Other endpoint names in this map are proposed and use the same `/api/v1` prefix. Production calls require a verified Supabase user session and organization membership. Additional permissions are listed below.

| Screen and current behavior | Data, endpoints and entities | Authorization and backend services | Interactions and states |
| --- | --- | --- | --- |
| Overview and activity dialog display sample counts, workflow progress and notifications | `GET /overview`, `GET /audit-events` from requests, tasks, runs, approvals and audit events | Member, scoped aggregates and audit projection | Change period, inspect activity. Load cards, show recent activity or empty state, retry on failure |
| Request Centre at `#requests` runs the local request brief workflow | Active `GET/POST /operations`. Hosted entities are organizations, operational requests, workflow runs, tool runs, deliverables and execution events | Local single-user development. Hosted submission requires member rights. Python validates input and runs a registered workflow | Submit request, open a recent run, inspect output and events. Loading, empty, submitting, success and failure states |
| My Workspace dialog and seven workspace task boards use browser-local tasks | `GET /workspaces`, `GET /tasks?workspace=...` from workspace, assignment and task entities | Member with workspace access, task query service | Open assignment and filter board. Load cards, show assigned tasks or empty state, retry on failure |
| Tasks & Workflow at `#tasks`, creation and task detail | `GET/POST /tasks`, `GET/PATCH /tasks/{id}`, `GET /workflow-runs/{id}` from tasks, assignments, run and step entities | Assigned users update allowed fields, operators assign and start runs, orchestration enforces transitions | Create, inspect and edit drafts, monitor steps. Loading, empty, saved, conflict and failure states |
| Tool catalogue and execution monitoring | Local run detail shows tool names and recorded step states. Future `GET /tools`, `GET /tool-runs/{id}`, `PATCH /tools/{id}` use versioned tools and run history | Members see approved tools and visible runs, admins manage availability, operators invoke authorized tools through workflow policy | Discover, inspect run evidence, enable approved releases. Loading, empty, completed, blocked and failed states |
| Deliverables at `#deliverables` filters demo tasks for review. Task detail holds demo draft, approve and revision controls | `GET /deliverables`, `POST /tasks/{id}/deliverables`, `GET /approvals`, `POST /approvals/{id}/decision` from versions, files, review assignments and decisions | Assignee submits, designated reviewer decides, delivery worker enforces a valid approval | Submit version, inspect evidence, approve or request revision. Loading, empty queue, saved decision, stale version and failure states |
| Performance at `#performance` uses period controls and demo data | `GET /performance?period=...` from tasks, run events and analytics snapshots | Member with scoped reporting access, aggregation service | Switch period. Loading, populated, no data and failure states |
| Administration at `#admin` switches or creates demo organizations and previews invitations | `GET/POST /organizations`, `GET /members`, `POST /invitations` from organizations, memberships, invitations and integration settings | Membership for reads, org admin for invitations and settings, explicit onboarding permission for creation | Switch organization, invite, manage roles. Loading, empty roster, invitation sent, permission and conflict states |
| Sign-in and demo profile dialog | `POST /session` uses Supabase Auth and SSR session cookies. Proposed `GET /me` returns identity and organization memberships | Verified claims and organization membership for protected requests | Sign in and sign out. Invalid credentials, expired session and unavailable service states |
| Knowledge Centre, help, support and feature dialogs | Static copy today. A future knowledge library uses `GET /knowledge` and organization-scoped articles | Static help public, authenticated member for internal knowledge | Read help or open an article. Library loading, no matches and failure states |

## Active development contract

`GET /api/v1/operations` returns `{ source: "local_execution", tools, requests }` with up to 25 requests, newest first. A fresh database returns an empty request list. Tools have `id` and `title` fields.

`POST /api/v1/operations` accepts JSON `{ submissionId, title, description, priority }`. Supply a UUID submission ID, a trimmed 1–120 character title, a trimmed 1–4000 character description, and one of `low`, `normal`, `high`, `urgent`. The body limit is 64 KiB. The operation resource follows [operations-contract.ts](../app/operations-contract.ts). Creation returns 201. Replay of the same normalized submission returns 200 with the existing request and run. Reusing the ID for different values returns 409. Errors use `{ error: string }`. A stored workflow failure is represented by a failed run in the operation resource.

The Python registry exposes versioned trusted callables. Its executor validates input and output, and the sequential engine carries each tool's result into the next step. The first workflow normalizes submitted text and formats a brief. SQLite records the request, steps, output and history in one transaction for this short, deterministic workflow. Priority is recorded as metadata. Local history is a development record.

## Hosted request intake

Apply the migrations in order to a Supabase project. Provision a confirmed email/password user and create an organization and membership through an administrative database connection. Set the project URL and publishable key in `.env.local` using the names in `.env.example`. Set `NEXOPS_ORGANIZATION_ID` to scope the deployment to a particular organization. With that setting unset, Request Centre selects the user's sole membership and prompts for configuration if multiple memberships exist. Restart Next.js and open `/sign-in`. The Supabase SSR client stores the session in cookies, and Next.js Proxy refreshes it on Request Centre API calls. Users with sessions from the previous access-token-only implementation need to sign in once. [Supabase SSR https://supabase.com/docs/guides/auth/server-side/creating-a-cliensetup](t)

Hosted `GET /api/v1/operations` returns `source: "supabase"`. Hosted `POST` returns 202 with the queued request, including on an identical replay. The submit function derives the actor from the Supabase token, checks membership and creates the request, queued run and intake event in one transaction. Members see their own requests. Operators, reviewers and admins can read organization requests. Child records inherit request visibility. [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Supabase database functions](https://supabase.com/docs/guides/database/functions)

Hosted runs stay queued until a Python worker is connected. Local development still executes the workflow synchronously. Hosted secret keys are unnecessary for intake.

## Workspace routes and contracts

The shared app shell links to `/`, `/workspace`, `/tasks`, `/deliverables`, `/performance`, and `/knowledge`. The top-level task, deliverable and performance pages continue to show labeled Examtice demo data. Hosted task and deliverable records are accessed inside assigned workspaces. The direct Request Centre link remains `/#requests`. Settings is outside primary navigation and requires an organization administrator.

| Route or area | Data and permission |
| --- | --- |
| `/workspace` and `/workspace/[workspaceKey]` | Verified Supabase session and matching workspace membership. The index lists assignments only. Use `org` to disambiguate the same workspace key across organizations. Unknown and unauthorized keys share the same access-denied state. |
| `?area=overview` and `?area=my-tasks` | The current user's tasks, ordered by priority and due date. Completing an assigned task records an audit event. |
| `?area=tools` | Entry point to Request Centre. Workspace-specific tool and integration configuration is pending. |
| `?area=deliverables` | Workspace deliverables and latest review feedback. Authors edit drafts and requested changes. Reviewers and workspace admins review other authors' submissions. |
| `/settings` | Organization administrator gate. Integration metadata and activity logs require both workspace and organization administrator access in the database. The settings UI is informational. |

The `status` and `page` parameters support shareable filtered lists. Workspace pages check membership before streaming the selected area. Workspace, Settings and Request Centre links skip speculative data prefetch.

Server Actions verify identity and membership before invoking `apply_workspace_action` or `toggle_workspace_task`. Task toggles send a record ID, expected status revision and mutation ID. The database checks the assignee, locks the record, rejects stale revisions and records one activity event per accepted mutation. Reopening restores the pre-completion status. Previously completed tasks reopen as Open because their earlier status was never recorded. Apply the reversible-task migration before deploying the frontend that reads these columns.

Deliverable submissions and review decisions update the UI after server confirmation. The database checks the role, ownership and transition, and writes the review decision and audit event in the same transaction. Delivery currently uses text records. Storage and attachment policy require an IRIS decision.

`/dev/responsive` is registered only by the development server. It showcases sample workspace controls and reads no tenant data.

Apply the workspace migration after the original operations and request-intake migrations. A database administrator provisions a profile tied to an existing Auth user, a workspace attached to an existing organization using one of `workspace-1` through `workspace-7`, and a workspace membership tied to that user's organization membership. The three role keys are `member`, `reviewer`, and `admin`. The migration seeds role definitions and leaves tenant data to provisioning. The new workspace schema has local PostgreSQL test coverage. Deploy it through the target environment's migration process.

The next integration is a durable Python worker for `request-brief@1`. It will claim hosted runs and persist each step’s status, the generated brief, and terminal events behind the existing Request Centre contract. The [first delivery milestone](execution-architecture.md#first-delivery-milestone) defines the acceptance tests and the sequence for adding human actions, approvals, and delivery.

## Run the local slice

In one PowerShell terminal at the repository root, run `python -m backend.server` with Python 3.12 or later. The default database is `.nexops/operations.sqlite3`. Set `NEXOPS_DEV_DB` to use a different file.

In another PowerShell terminal run `$env:NEXOPS_LOCAL_EXECUTION = '1'` followed by `npm.cmd run dev -- --hostname 127.0.0.1`. Open `http://127.0.0.1:3000/#requests`. The optional `NEXOPS_DEV_PORT` must match in both terminals and defaults to 8765. Use loopback for both processes. This flag selects the Python service during development, including when Supabase is configured. Clear it to use hosted intake.
