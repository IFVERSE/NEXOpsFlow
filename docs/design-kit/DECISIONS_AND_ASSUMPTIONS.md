# Decisions, Assumptions & Open Questions

## Decisions captured from supplied instructions
- Six primary navigation sections only.
- Seven functional workspaces use one reusable layout.
- Each workspace has Overview, My Tasks, Tools, Deliverables.
- Admin, integrations, and system configuration are restricted.
- Progressive disclosure, minimal cognitive load, contextual navigation, guided onboarding, and adaptive adoption are core UX principles.
- Responsive design must support touch and precision input.
- Performance work includes code splitting, lazy loading, asset optimization, and selective virtualization.
- Optimistic updates require clear failure handling.
- Optional PWA, desktop, and native wrappers are not mandatory for the first release.

## Assumptions used in this starter
- Next.js App Router and TypeScript are the proposed web baseline.
- Supabase is the proposed database/auth/storage platform.
- The seven official workspace names were not supplied; neutral placeholders are used.
- Role names and permissions are illustrative and must be approved by IRIS.
- The sample SQL is a starting point and needs security review.

## Open questions for IRIS owners
1. What are the official names and purposes of the seven workspaces?
2. Which roles exist, and can one user belong to multiple workspaces?
3. Which actions require one or multiple approvals?
4. Are deliverables files, records, links, or combinations?
5. What data is confidential, and what retention rules apply?
6. Is offline access a requirement? Which data may be cached?
7. Is a mobile app-store release required, or is responsive web/PWA sufficient?
8. What hosting, identity, monitoring, and backup infrastructure is already approved?
9. What are the current production performance and test baselines?
10. Which existing IRIS features must remain unchanged during integration?

## Explicit boundary
This package does not claim to have accessed an IRIS repository, inspected previous test runs, deployed infrastructure, or verified live data access policies.
