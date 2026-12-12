# Interaction performance verification

## Changes by phase

| Phase | Implementation |
| --- | --- |
| Baseline | Production Chromium lab, Turbopack analyzer snapshot and opt-in Web Vitals console reporting |
| Responsive UI | Fluid design tokens, container-based workspace cards, touch affordances and a development-only gallery |
| Loading and data | Membership-gated workspace streaming, network-aware public prefetch and reversible, audited task updates |
| Motion | Token-based compositor properties, optional workspace reveal and 4× CPU interaction instrumentation |
| Accessibility | Shared native dialogs, touch dismissal, keyboard shortcuts, combobox semantics and contrast corrections |
| Guardrails | CSS check, browser and lab CI job, performance measurements and implementation guidance |

## Cold navigation

The production Chromium lab used the same local fixture and profiles as the [baseline](BASELINE.md). These are cold single-navigation samples. Desktop LCP passed across all eleven views. Mobile LCP passed on two of eleven views, with nine exceeding 2.5 s. All views met the CLS budget, with a maximum of 0.017. Decoded JavaScript dropped by 92–95 kB on each route measured before and after. The prefetched Knowledge Centre shell painted in 205 ms and exceeded the 100 ms target.

| View | Mobile LCP before → after (ms) | Desktop LCP before → after (ms) | After CLS mobile / desktop | After JS mobile / desktop (decoded bytes) |
| --- | ---: | ---: | ---: | ---: |
| Overview | 5980 → 5876 | 848 → 1472 | 0 / 0 | 509809 / 509809 |
| Workspace index | 4160 → 6220 | 272 → 328 | 0 / 0 | 510726 / 510726 |
| Workspace Overview | 3580 → 2416 | 248 → 360 | 0.008 / 0 | 518246 / 518246 |
| My Tasks | 5060 → 6732 | 236 → 396 | 0.006 / 0 | 518246 / 518246 |
| Tools | 1976 → 5264 | 232 → 348 | 0.006 / 0 | 518246 / 518246 |
| Workspace Deliverables | 7792 → 2620 | 248 → 340 | 0.006 / 0 | 518246 / 518246 |
| Request Centre | 5068 → 2156 | 480 → 1132 | 0 / 0.017 | 514552 / 514552 |
| Tasks & Workflow | — → 6920 | — → 924 | 0 / 0 | 511288 / 511288 |
| Deliverables | — → 10404 | — → 656 | 0 / 0 | 511288 / 511288 |
| Performance | — → 4416 | — → 724 | 0 / 0 | 510791 / 510791 |
| Knowledge Centre | — → 3524 | — → 288 | 0 / 0 | 512675 / 512675 |

## Interaction trace

Chromium recorded the following under 4× CPU slowdown on the local Windows host. Event Timing durations are reported for these scripted interactions. They do not represent field INP.

| Flow | Longest main-thread task (ms) | Longest input event (ms) | Within 50 / 200 ms budgets |
| --- | ---: | ---: | --- |
| Open drawer | 435 | 624 | No |
| Switch workspace area | 261 | 256 | No |
| Toggle task status | 454 | 504 | No |
| Type in command search | 72 | 160 | No |

The strict CI modes enforce the 50 ms main-thread budget, 200 ms event budget, 100 ms prefetched-shell limit, 2.5 s cold LCP and 0.02 CLS. They also compare decoded JavaScript to the recorded baseline. The four primary views added to the post-change cold lab use the largest baseline route bundle as their initial ceiling. Budgets use the measured values without an added timing tolerance.

## Browser and backend coverage

- The screenshot suite checked both themes at 360, 390, 768, 1024, 1440 and 1920 px and used DPR-adjusted 200% reflow emulation. See [mobile workspace](screenshots/workspace-dark-390.jpg) and [desktop dashboard](screenshots/dashboard-light-1440.jpg).
- The keyboard and axe runs checked focus containment, Escape, return focus, shortcut behavior, reduced motion, touch dismissal in Chromium emulation and serious or critical violations on the primary pages.
- The database tests exercised unauthorized access, retry deduplication, revision conflicts, exact reopening and hosted intake against embedded PostgreSQL. The local smoke test exercised Request Centre through the browser, Next.js and the Python engine and verified that the development gallery was available.

## Remaining verification

The lab does not establish p75 field INP or consistent frame pacing on 60 Hz or 120 Hz devices. Physical touch devices, screen readers, and the hosted Supabase migration were outside the runs above. Task comments and server-persisted saved filters still need contracts. The gallery currently covers workspace records and the guide.

### Needs IRIS decision

- Confirm the fallback reopening behavior for tasks completed before the migration. Those tasks reopen as Open because their previous status is unavailable.
