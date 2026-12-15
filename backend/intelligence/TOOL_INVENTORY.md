# Search Intelligence tool inventory

This inventory distinguishes implemented functions from planned capabilities. “Implemented” means source exists locally; it does not imply a production integration or verified external result. The existing execution and SEO workflow remains the registration path; this increment adds its crawler policy output to crawl-based reports.

| Category | Tool / capability | Status | Inputs and outputs | Permissions and dependencies | Tests |
|---|---|---|---|---|---|
| Technical SEO Intelligence | Robots-aware crawler, URL discovery, sitemap and route inventory | Implemented | Authorized HTTPS origin; page, link, sitemap, robots, response and optional rendered-page observations | Public-address-safe fetcher, robots policy, configured scope, request limits | `test_engine.py`, `test_production.py` |
| Technical SEO Intelligence | Metadata, indexability, canonical, redirect, internal-link and structured-data diagnostics | Implemented | Crawl record; prioritized findings with affected URLs and recommendations | Read-only crawl | `test_engine.py`, `test_seo_checks.py` |
| Technical SEO Intelligence | AI crawler declared-policy analyzer | Implemented in this increment | robots.txt text, HTTPS origin and up to 50 paths; per-agent declared allow/deny/unknown | No network access in analyzer; crawl integration reuses the existing robots fetch | `test_ai_crawler_access.py` |
| Technical SEO Intelligence | JavaScript rendering comparison | Implemented | Static and rendered page observations | Optional Playwright renderer, same guarded fetcher | `test_production.py` |
| Search Performance and Growth Analytics | Search Console CSV analysis and opportunity grouping | Implemented | User-provided export; query/page opportunities and cannibalization | User-provided first-party data | `test_engine.py`, `test_search_service.py` |
| Programmatic SEO Engineering | Structured data and sitemap validation | Implemented as SEO CLI commands | Local/project-scoped files or configured audit target; structured findings | Explicit CLI invocation | `test_seo_cli.py` |
| Content Intelligence and Editorial Engineering | Competitor content pattern research and original draft workflow | Implemented with limits | User-provided public URLs and first-party context | Consent gate; transient source text and guarded fetch | `test_content_gap.py`, workflow tests |
| SEO Software Engineering | Configured technical SEO CI audit and baseline comparison | Implemented | Project config, routes, optional prior report; report and exit code | Exact HTTPS host allowlist; read-only checks | `test_seo_cli.py` |
| AI Search / GEO / AEO Intelligence | Evidence-backed AI answer citation history and opportunity miner | Not implemented | Requires provider observation records, prompt configuration, timestamp and citations | No private ranking or citation claims | — |
| SEO Causal Intelligence Graph | Cross-entity cause and effect graph | Not implemented | Requires durable typed relationship model and evidence provenance | Tenant-scoped persistence required | — |
| Website SEO Digital Twin | Historical site snapshots and proposed-change simulation | Partial | Crawl snapshots and baseline comparison exist; full versioned graph/simulation does not | Site ownership and storage policies required | — |
| Programmatic SEO Engineering | Validated data-to-page compiler with duplicate detection and approval | Not implemented | Requires source data, templates, quality checks and review workflow | Publishing requires explicit approval | — |
| Product-Led SEO and Conversion Intelligence | Product/search conversion attribution | Not implemented | Requires authorized analytics and conversion events | Provider authorization and retention rules required | — |
| Backlink and Digital Authority Intelligence | Backlink graph and authority monitoring | Not implemented | Requires licensed/authorized provider data | No fabricated competitor metrics | — |
| Website Monitoring and Autonomous Maintenance | Continuous monitor and recovery | Partial | On-demand monitoring workflow exists; schedule health and automatic recovery are not established | Worker health, approval and audit gates required | — |
| Strategic Growth and Business Intelligence | Correlated growth anomaly investigation | Partial | Search exports and opportunity scoring exist; cross-source anomaly model does not | First-party source integrations required | — |

## Registration and execution

Existing workflow tools are wired through `backend/intelligence/nexops/engine.py` and `agents.py`; standalone project audits are exposed by `backend/intelligence/nexops/seo_cli/cli.py`. The crawler policy analyzer is called by the existing crawl function, so the result appears in the technical report and SEO CLI JSON report without adding a new execution endpoint. It is versioned with the package release rather than independently hot-swappable. Future tools should declare an input/output schema, permission class, version, timeout, deterministic tests and evidence shape before registration.
