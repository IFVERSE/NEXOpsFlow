# NEXOpsFlow Architecture

This document records the design kit’s workspace and UI foundation. The [execution architecture](../execution-architecture.md) governs the operational lifecycle, service boundaries, and delivery order.

## High-level model

```text
Browser / PWA
  ├── Next.js App Router
  │    ├── Shared authenticated application shell
  │    ├── Role-aware navigation and workspace template
  │    ├── Server Components for secure reads
  │    ├── Route Handlers / Server Actions for mutations
  │    └── Client components for interactive controls
  └── Supabase
       ├── Auth (identity)
       ├── PostgreSQL (source of truth)
       ├── RLS (record-level authorization)
       └── Storage (deliverable files)
```

## Responsibility boundaries

### UI
- Render only navigation and workspaces the current user is authorized to see.
- Never treat hidden UI as security.
- Keep shared layout generic; inject workspace configuration and authorized content.

### Application server
- Validate request payloads and user session.
- Apply business rules and approval transitions.
- Avoid exposing service-role credentials to the client.
- Emit auditable events for important state changes.

### Database
- Own durable records and relationships.
- Enforce RLS on exposed tables.
- Index foreign keys and common filters.
- Keep approval history and audit events traceable.

## Suggested entities
- profiles: user profile linked to auth.users
- roles: role definitions
- workspaces: workspace catalog
- workspace_members: membership and role assignment
- tasks: assigned work and status
- deliverables: submitted outputs and file metadata
- approvals: decisions, comments, reviewer, timestamp
- validation_results: validation outcomes linked to deliverables
- activity_logs: important events
- integrations: restricted external-service configuration metadata

AI-specific tables such as ai_requests should be added only if required by approved IRIS features. Performance metrics need a defined event model and retention policy before implementation.

## Authorization
Use a deny-by-default model:
1. Authenticate the user.
2. Resolve active workspace membership.
3. Check role/capability for the requested action.
4. Enforce record-level rules through RLS.
5. Validate state transitions on the server.
6. Record sensitive actions in the audit trail.

## State and caching
- Server Components for initial data and secure server reads.
- TanStack Query only for client-managed cache, polling, or mutation workflows that benefit from it.
- URL parameters for shareable filters and pagination.
- Optimistic updates only for reversible actions, with rollback and reconciliation.
- Do not cache sensitive data in a service worker by default.

## Optional packaging
PWA is the first optional distribution layer if installability and limited offline access are useful. Tauri and Capacitor are separate decisions; do not introduce both automatically. Native wrappers require a security review, platform-specific QA, and a maintenance owner.
