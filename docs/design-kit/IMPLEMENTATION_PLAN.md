# Implementation Plan

## Phase 0 — Discovery and repository baseline
- Obtain the real IRIS repository and identify framework version, routing convention, auth flow, existing components, deployment target, and current tests.
- Inventory current screens and map each to the six primary navigation sections.
- Confirm official names and membership rules for all seven workspaces.
- Record existing test results before changing code.

**Exit:** approved route map, role matrix, workspace taxonomy, and baseline test report.

## Phase 1 — Design foundation
- Add tokens for color, type, spacing, radius, elevation, motion, and breakpoints.
- Establish accessible button, input, badge, dialog, menu, tabs, table, empty-state, skeleton, and alert patterns.
- Build the responsive application shell and navigation.
- Add dark theme only if it is a supported product requirement.

**Exit:** design review across mobile, tablet, desktop; keyboard and contrast checks.

## Phase 2 — Workspace template
- Build the shared workspace shell.
- Render four standard areas from configuration.
- Add seven workspace configurations and role-aware tool lists.
- Implement empty, loading, error, and permission-denied states.

**Exit:** all seven workspace configurations render through one layout.

## Phase 3 — Data and security
- Confirm schema and data ownership.
- Apply migrations to development.
- Implement RLS policies and SQL allow/deny tests.
- Integrate Auth, membership resolution, Storage policies, and approval transitions.

**Exit:** automated RLS tests pass for anonymous, ordinary member, reviewer, and administrator test identities.

## Phase 4 — Workflow and onboarding
- Implement task assignment, status transitions, handovers, deliverable submission, review, and approval.
- Add guided onboarding and contextual help.
- Add audit events for high-impact actions.

**Exit:** end-to-end workflow succeeds for each relevant role.

## Phase 5 — Performance and resilience
- Measure route-level performance and bundle size.
- Add image/font optimization and code splitting where measured.
- Add pagination; virtualize only large lists after profiling.
- Define offline scope and conflict behavior before enabling service-worker writes.

**Exit:** performance budget and device/network test results are documented.

## Phase 6 — Release readiness
- Run unit, component, E2E, accessibility, security, and RLS tests.
- Test backup/restore and migration rollback.
- Review logs, monitoring, retention, and incident response.
- Obtain IRIS product and security sign-off.

**Exit:** release checklist approved; production deployment performed by authorized maintainers.
