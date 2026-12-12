# Interaction performance baseline

Measured before changing the interface at `efe81a6` with Next.js 16.5.0, production mode, Chromium and the local Supabase fixture. Each cell represents one cold navigation in a fresh browser context with an authenticated fixture session. Mobile used 360 × 800, 150 ms latency, 1.6 Mbps down, 0.75 Mbps up and 4× CPU slowdown. Desktop used 1440 × 900 with no throttling.

| Route | Mobile LCP (ms) | Desktop LCP (ms) | Mobile CLS | Desktop CLS | Mobile JS (decoded bytes) | Desktop JS (decoded bytes) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Overview | 5980 | 848 | 0 | 0 | 604032 | 604529 |
| Workspace index | 4160 | 272 | 0 | 0 | 604949 | 604949 |
| Workspace Overview | 3580 | 248 | 0.008 | 0 | 610608 | 610608 |
| My Tasks | 5060 | 236 | 0.008 | 0 | 610608 | 610608 |
| Tools | 1976 | 232 | 0 | 0 | 610608 | 610608 |
| Workspace Deliverables | 7792 | 248 | 0.007 | 0 | 610608 | 610608 |
| Request Centre | 5068 | 480 | 0 | 0.017 | 608775 | 609272 |

The baseline missed the mobile LCP budget on six of seven views. All measured views met the CLS budget. The dashboard and workspace routes use dynamic rendering in the `next build` report. The Turbopack bundle analyzer completed with `node node_modules/next/dist/bin/next analyze --output --snapshot interaction-baseline`. The table records the JavaScript Chromium actually downloaded rather than the full analyzer graph.

Run `npm run perf:lab` after installing Chromium with `npx playwright install chromium`. Set `NEXOPS_TEST_CHROMIUM` to use an existing Chromium executable. The lab starts a fresh local fixture and writes the raw result to `test-results/perf-lab.json`. Run it on an idle host. The baseline does not contain field INP or a lab interaction trace.
