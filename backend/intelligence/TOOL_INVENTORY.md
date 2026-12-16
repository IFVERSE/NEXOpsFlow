# Search Intelligence tool inventory

“Implemented” means local source, schema, registration and tests exist. “Partial” means an existing capability works but its direct provider integration, scheduling, or full product lifecycle remains incomplete. “Incoming development” is not executable and is shown that way in the workspace UI. Local tests do not establish production provider credentials or live results.

## Shared SDK and execution surface

| Component | Status | Contract and permissions | Dependencies / tests |
|---|---|---|---|
| Tool categories | Implemented | Twelve typed categories in `nexops.toolkit.models.ToolCategory` | Python enum |
| Tool definitions and version registry | Implemented | Stable `name@version`; Pydantic input/output schemas; category, lifecycle, timeout, retry and permission metadata | `ToolRegistry`; `test_toolkit.py` |
| Shared executor and history | Implemented | Schema validation, permission checks, tenant records, trace IDs, input digest, safe error category, validated output and audit event | Existing `nexops.docs` store; `test_toolkit.py` |
| Permission enforcement | Implemented | `workspace_read`, `workspace_admin`, `external_consent`, `external_billable`, `draft_proposal`, `approved_write`, `untrusted_code` | Authenticated workspace role + explicit per-call consent/approval; `test_toolkit.py` |
| Retry and recovery | Implemented with limits | Maximum three attempts only for idempotent tools and declared retryable errors; a failed idempotent key can resume; non-idempotent failures cannot replay under that key | `test_toolkit.py` |
| Idempotency | Implemented | Hash scoped to organization, actor, tool version and caller key; successful result replay; concurrent/running duplicate refused | `nexops.docs`; `test_toolkit.py` |
| Sandbox adapters | Partial | Trusted registered Python callables only; user-provided code is refused | In-process adapter is not an OS sandbox; isolated container/VM is Incoming development |
| Workflow registry and executor | Implemented | Versioned DAG; `$ref` inputs; parallel ready steps; persisted step history; resumable approvals; draft-proposal gate validation | `test_toolkit.py` |
| Structured logs, metrics and tracing | Partial | Safe structured failure fields, audit chain, per-process counters, duration totals and trace IDs | Durable metrics exporter and distributed tracing backend are Incoming development |
| Developer template and guide | Implemented | `register_tool()` extension helper; new handlers do not require core-executor edits | `TOOL_DEVELOPMENT.md` |
| Tool lifecycle/versioning | Partial | Versioned immutable registration; deprecated/disabled/incoming lifecycle metadata; duplicate versions refused | Operator-managed activation/deprecation UI and migration tooling are Incoming development |

## Registered tools

| Tool | Purpose / status | Inputs → outputs | Permission | Tests |
|---|---|---|---|---|
| `seo_crawl@1.0.0` | Existing robots-aware bounded crawl | URL, crawl options → route/page/link/sitemap/render inventory | `external_consent` | `test_production.py`, `test_engine.py`, `test_toolkit.py` |
| `seo_diagnose@1.0.0` | Existing metadata, indexability, canonical, redirect, schema and internal-link findings | Crawl record + optional weights/outcomes → finding list | `workspace_read` | `test_engine.py`, `test_production.py`, `test_toolkit.py` |
| `seo_pagespeed@1.0.0` | Existing PageSpeed Insights lab result and returned `loadingExperience` field data | Public origin → PSI diagnostics | `external_consent` | Existing SEO tests; `test_toolkit.py` |
| `seo_keywords@1.0.0` | First-party Search Console CSV analysis | CSV + optional fitted curve → opportunity groups | `workspace_read` | `test_engine.py`, `test_search_service.py`, `test_toolkit.py` |
| `seo_fixes@1.0.0` | Draft code/content suggestions; does not apply changes | Findings + crawl → proposed change list | `draft_proposal` | `test_engine.py`, `test_toolkit.py`; existing workflow hash-bound approval |
| `seo_competitor_page@1.0.0` | One public competitor page, respecting robots policy | Public URL → transient crawl evidence | `external_consent` | `test_content_gap.py`, `test_toolkit.py` |
| `chrome_crux_query@1.0.0` | CrUX field metrics | Public HTTPS URL + optional device → provider record/config/timestamp/metrics | `external_billable` | `test_toolkit.py`, `test_search_providers.py`; API calls mocked |
| `grok_visibility_observe@1.0.0` | One Grok API web-search observation | Prompt, brand names, region/language hints → response, provider citations, evidence, timestamp, repeat group and limits | `external_billable`, non-idempotent | `test_toolkit.py`, `test_search_providers.py`; API calls mocked |

All existing agent tool invocations are routed through this executor. Provider credentials are server-side only. Tool inputs are not copied into execution logs; output is retained when required for workflow handoff and evidence history.

## Registered workflow

| Workflow | Status | Steps and approval | Test |
|---|---|---|---|
| `search_observation@1.0.0` | Implemented | Runs Grok web-search and CrUX steps concurrently, stores provider evidence, then pauses for an administrator review record. Resumes the same run without repeating completed calls. | `test_toolkit.py` |
| Existing SEO audit/content workflows | Implemented through existing request orchestrator | Crawl/diagnostics and draft generation; proposed SEO changes and content drafts pause at existing hash-bound reviewer approval; implementation/publishing remains a human step | `test_engine.py`, `test_content_gap.py`, `test_seo_optimizer.py` |

## Search Intelligence maturity

| Category | Status | Notes |
|---|---|---|
| Technical SEO Intelligence | Implemented | Guarded crawler, diagnostics, rendering comparison, sitemap/robots, metadata and schema checks |
| AI Search, GEO and AEO Intelligence | Partial | Grok API web-search observations; no consumer-interface or guaranteed ranking claim; other engines Incoming development |
| SEO Generators and Structured Data | Partial | Existing CLI validation; reusable web generator suite Incoming development |
| Keyword and SERP Intelligence | Partial | GSC CSV; licensed SERP connectors Incoming development |
| Programmatic SEO Engineering | Incoming development | No approved data-to-page compiler/publisher |
| Content Intelligence and Editorial Engineering | Implemented | On-demand source patterns and original drafts with review and manual publishing |
| Product-Led SEO and Conversion Intelligence | Incoming development | Requires authorized analytics and attribution |
| Backlink and Digital Authority Intelligence | Incoming development | Requires licensed/authorized provider |
| Search Performance and Growth Analytics | Partial | GSC CSV and CrUX; direct GSC OAuth, GA4 and Bing integrations Incoming development |
| SEO Software Engineering and Automated Implementation | Partial | Reviewable proposals and regression checks; GitHub App and automatic branch/PR workflows Incoming development |
| Website Monitoring and Autonomous Maintenance | Partial | On-demand scans and scheduled queue foundation; continuous anomaly detection/recovery Incoming development |
| Strategic Growth and Business Intelligence | Partial | Opportunity scoring exists; causal graph and change simulation Incoming development |

## Provider connectors

| Provider | Current state |
|---|---|
| Google Search Console | CSV import/analysis available; OAuth Search Analytics API Incoming development |
| Google Analytics 4 | Incoming development |
| Bing Webmaster Tools | Incoming development |
| PageSpeed Insights | Existing partial diagnostics |
| Chrome UX Report | Query adapter implemented; requires `CRUX_API_KEY`; no record means eligibility is unknown |
| SERP data providers | Incoming development pending licensed provider and credentials |
| Backlink intelligence providers | Incoming development pending licensed/authorized provider |
| AI answer engines | xAI Grok API with web search implemented; all other engines Incoming development |
| GitHub | Existing SEO-specific staged publisher is separate; workspace App/PR integration Incoming development |
| Deployment providers | Incoming development; no deployment action is exposed by this SDK |

AI observation limitations, provider query configuration, database records, execution boundaries and extension instructions are in [Search Intelligence Architecture](../../docs/search-intelligence-architecture.md) and [Tool Development Guide](TOOL_DEVELOPMENT.md).
