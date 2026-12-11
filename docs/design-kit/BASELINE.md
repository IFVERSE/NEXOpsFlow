# Repository baseline

Recorded on 11 December 2026 on `feat/design-kit-integration`, before design integration.

| Check | Result |
| --- | --- |
| `npm.cmd ci` using the workspace npm cache | Passed. Installed 47 packages, npm reported zero vulnerabilities. |
| `npm.cmd run typecheck` | Passed. |
| `npm.cmd run lint` | Unavailable. No lint script or ESLint configuration existed. |
| `npm.cmd run build` | Passed. Next.js 16.5.0 built the dashboard, sign-in, todos, session and operations routes. |
| `npm.cmd run test` | Unavailable. No test script or checked-in suite existed. The kit's static report describes its starter files. |

Node.js 26.13.1 and npm 11.20.0 on Windows. The root App Router uses react, TypeScript and existing CSS. There was no Tailwind installation. The `@/*` alias resolves at the repository root. The logged-in Request Centre uses the existing Supabase migrations and SSR session handling. The Python service supports a local-only SQLite workflow. Dashboard workspace, task and analytics screens display demo data and store demo changes in the browser.

[Kit reconciliation](RECONCILIATION.md)
