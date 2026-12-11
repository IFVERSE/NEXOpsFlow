# NEXOpsFlow Test Plan

## Important status
This file is a test plan, not a report of tests already run against the IRIS production application.

## Test matrix

| Area | Test | Expected result |
|---|---|---|
| Navigation | Open each of six primary sections | Correct route and active state |
| Permissions | User without membership opens workspace URL directly | Access denied server-side |
| Workspace reuse | Render all seven workspace configs | Same shell, correct role-specific content |
| Four areas | Open each workspace | Overview, My Tasks, Tools, Deliverables present |
| Onboarding | First-time user starts and skips guide | Guidance is useful and skippable |
| Empty states | Workspace has no tasks | Clear explanation and next step |
| Forms | Submit invalid fields | Inline, accessible error guidance |
| Deliverables | Submit item | State changes only after server confirms |
| Approval | Unauthorized user attempts approval | Server rejects action |
| RLS | Read/update records outside membership | Denied by database policy |
| Responsive | 360px, 768px, 1024px, 1440px, 1920px | No critical overflow or lost actions |
| Keyboard | Navigate without pointer | All controls reachable and operable |
| Motion | Enable reduced-motion preference | Non-essential motion reduced/removed |
| Performance | Test low/mid-range device and throttled network | Meets agreed budget |
| Offline | Lose network during read/write | Honest offline state; no false success |
| Upload | Upload unsupported/oversized file | Clear validation and safe rejection |

## Automated suites
- Unit: workspace configuration validation, permission helpers, status transition rules.
- Component: navigation, dialog, form, empty/loading/error states.
- E2E: sign-in, workspace entry, task completion, deliverable submission, reviewer approval.
- Database: RLS allow/deny assertions for each exposed table and operation.
- Accessibility: automated checks plus manual keyboard and screen-reader review.

## Release gate
No production release based solely on static code checks. Attach CI logs, RLS test output, E2E report, accessibility findings, and a signed acceptance checklist.
