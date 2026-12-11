# Design kit verification

Executed on 11 December 2026 in the NEXOpsFlow workspace on Windows with Node.js 26, Next.js 16.5.0, local Chromium via Playwright, Python 3.12, and embedded PostgreSQL. The Playwright Supabase fixture used the actual migrations and PostgreSQL roles for workspace reads and writes.

| Check | Result | Evidence |
| --- | --- | --- |
| `npm.cmd ci` | Pass at baseline | Clean dependency installation before implementation. |
| `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` | Pass | ESLint reported no errors or warnings. TypeScript passed. Next.js compiled and built the production routes. |
| `npm.cmd test` | 3 passed | Design configuration, six destinations, seven workspaces, four areas, token groups, reduced motion, transition rules, and PostgreSQL authorization. The original intake function still queued a run and handled duplicate submission ids. |
| `npm.cmd run audit:repo` | Pass | Repository candidate files were scanned for credential patterns and privileged public environment names. Local env files are Git-ignored. |
| `npm.cmd run test:e2e -- --reporter=list` | 4 passed | Sign-in and invalid credentials, authorized entry, task completion, deliverable submission and review, invalid approval and cross-tenant denial, workspace loading, empty and retry states, onboarding skip and replay, responsive navigation and accessibility. |
| `npm.cmd run test:local` | Pass | Started Python with `-m backend.server` and Next.js in dev mode. The browser submitted a request and displayed its Python-generated brief. The HTTP smoke check also verified execution steps, idempotent replay, and SQLite history. |
| Axe and keyboard | Pass in sampled screens | No axe A/AA findings in the desktop dashboard, workspace and mobile drawer in both themes. Keyboard checks covered the skip link, drawer focus trap, Escape, focus return, and the onboarding entry point. |

## Responsive evidence

The dashboard and My Tasks were captured at 360, 390, 768, 1024, 1440, and 1920 CSS pixels in light and dark. Browser assertions found no horizontal overflow in these views. Workspace reflow was also tested at the 200% equivalent of a 1440-pixel viewport, using 720 CSS pixels at device scale 2.

| View | Light | Dark |
| --- | --- | --- |
| Dashboard at 1440px | [Screenshot](screenshots/dashboard-light-1440.jpg) | [Screenshot](screenshots/dashboard-dark-1440.jpg) |
| Workspace at 390px | [Screenshot](screenshots/workspace-light-390.jpg) | [Screenshot](screenshots/workspace-dark-390.jpg) |
| Workspace at 200% equivalent | [Screenshot](screenshots/workspace-light-200-percent-reflow.jpg) | [Screenshot](screenshots/workspace-dark-200-percent-reflow.jpg) |

[Complete screenshot matrix](screenshots/) · [Phase baseline](BASELINE.md) · [Reconciliation](RECONCILIATION.md)

## Needs IRIS decision

- Official names and purposes for the seven workspaces. The template uses provisional labels.
- Membership and role assignment rules, including whether a user may belong to multiple workspaces or organizations. The implementation scopes both records and actions by membership and keeps administrator data restricted.
- Review ownership and escalation policy. The current implementation allows a reviewer or workspace admin to review another author's work in their assigned workspace, with one decision per cycle.
- Attachment types, storage policies, data classification, audit retention, and offline access. The current workspace submits text deliverables and uses online-only actions.

## Rollout gaps

The workspace migration has been exercised in embedded PostgreSQL. Deploy it to the intended Supabase environment and provision the first organization and workspace memberships before live acceptance testing. Production-role browser testing, physical devices, manual assistive-technology testing, and a full accessibility audit were outside this verification. The existing hosted Request Centre worker, workspace tool integrations, and attachment storage remain separate work.
