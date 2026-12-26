<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Additional instruction: Existing frontend preservation and incremental integration

NEXOpsFlow already has a working Next.js dashboard and workspace UI. Continue, improve, complete and integrate that frontend into the full architecture.

### 1. Frontend assessment

Before editing frontend functionality, inspect the Next.js structure, pages and routes, layouts and navigation, reusable components, design tokens and styling, UI libraries and dependencies, dashboards and workspace interfaces, interactions and state, API usage and responsive layouts. Review the UI Design Conceptual Plan and design system. Record completed, partial, missing and non-functional behavior.

### 2. Preserve existing UI

Retain functional pages and components, design decisions and existing user data. Improve existing components where needed, reuse established patterns and avoid duplicate dependencies. Keep the design consistent across workspaces.

### 3. Map the frontend to backend architecture

Maintain the [frontend-to-backend integration map](docs/frontend-backend-integration.md). For each screen, document its purpose, data, endpoints, entities, authentication, authorization, Python services, expected interactions and loading, success, empty and error states.

### 4. Develop frontend and backend together

Develop the Next.js frontend, shared contracts and Python backend together. Prioritize requests, workflow monitoring, tasks, tool discovery and execution monitoring, approvals, deliverables and audit history. Label seed and mock data wherever it appears. Present recorded execution results only when backed by actual tool runs.

### 5. Maintain the existing design direction

Use the UI Design Conceptual Plan as the primary design reference. Make each interface accurately represent the platform's operational capabilities.

### 6. Updated implementation strategy

1. Inspect and document the existing frontend.
2. Finalize the system architecture and shared contracts.
3. Establish backend infrastructure and Supabase integration, including PostgreSQL, Auth, Storage and row-level authorization.
4. Build the Python Tool SDK, registry and execution engine.
5. Build the workflow orchestration engine.
6. Connect existing frontend modules to the implemented backend.
7. Develop missing frontend functionality while preserving existing work.
8. Implement approvals, integrations, auditability and monitoring.
9. Test complete user-to-execution workflows.
10. Harden the platform for production deployment.

## Cost and approval constraints (set by the owner, December 2026)

- Use only free tiers for now: GitHub, Vercel, Render and Supabase. Do not enable billing or paid APIs.
- Request approval before pushing to the default branch or changing a live site.
