# Search Intelligence and Tool Execution Architecture

## Current foundation

Search Intelligence uses the existing authenticated workspace API and the existing `nexops` PostgreSQL schema. There is no second credential table or parallel event store. Tenant-owned executions, idempotency keys, workflow runs, workflow steps, and AI answer observations are records in `nexops.docs`; each record is written under `as_org(workspace_id)` and remains subject to the existing database row-level policy. SQLite provides local development storage. These document kinds and Pydantic record models are introduced in code; no production migration is required.

Provider credentials are server-only environment variables (`CRUX_API_KEY`, `XAI_API_KEY`, and an explicitly selected `XAI_VISIBILITY_MODEL` or existing model setting). Credentials never enter the Next.js client, workspace database, execution input hash, structured logs, or tool catalog. The UI calls a Next.js server action, which forwards the authenticated Supabase bearer token to `POST /workspace`; Python independently verifies Auth and workspace membership before allowing a command.

## Records

| Record | Stored fields | Purpose |
|---|---|---|
| `tool_execution` | ID, `name@version`, actor/org, running/succeeded/failed, trace ID, UTC epoch timestamps, input SHA-256, attempt, validated output or safe error code | Execution history and workflow handoff |
| `tool_idempotency` | Organization-scoped hash of actor + tool version + submitted key, execution ID, terminal status | Deduplicate successful requests; permit safe recovery only for idempotent tools |
| `tool_workflow` | Workflow version, actor, trace ID, immutable input snapshot and input hash, lifecycle state | Resume and audit an orchestration run |
| `tool_workflow_step` | Run/step/tool key, state, execution ID, validated output, timestamps, approval token, safe error code | Dependency progress, approval pause and step history |
| `ai_visibility_observation` | Prompt, provider/model, UTC observation time, exact query configuration and operator hints, response text, provider citations, mention evidence, repeat group/number, limitations | Evidence-based, repeatable AI answer observations |

AI answer visibility is a sampled and variable observation of the xAI Grok API with web search. It is not a ranking guarantee, consumer-interface measurement or representation of other answer engines. Citations are recorded only when returned by the provider. The optional region is sent as xAI's approximate web-search region; language is retained as operator context and is not sent as a provider parameter. A missing CrUX record leaves eligibility unknown. `llms.txt` is optional documentation and does not guarantee indexing or AI citations.

## Execution and workflow model

`ToolCategory` defines the twelve Search Intelligence domains. Each `ToolDefinition` has a unique versioned key, category, Pydantic input and output models, permission, timeout, idempotency, retry limit, lifecycle state and registered handler. `ToolRegistry` rejects duplicate versions and invalid retry configuration. The application never resolves handler names from user input.

`ToolExecutor` validates input/output, authorizes the permission, executes only registered trusted handlers, applies bounded retries only to idempotent tools and declared retryable exceptions, records a trace and safe error category, and writes an audit event. Input bodies are represented in history by a digest; sensitive inputs are not copied to logs. Output is retained only where workflow handoff or evidence history requires it.

`ToolWorkflowExecutor` validates dependency graphs at registration, resolves explicit `$ref` mappings, executes independent ready steps concurrently, persists each step, stops at a review gate, and resumes without repeating succeeded steps. `draft_proposal` workflows must lead to a human approval gate. `approved_write` requires an administrator and an approval record/token. Repository modifications must use reviewable branches/patches. Production release and irreversible actions require the configured release authorization path. This increment does not implement automatic deployment or production writes.

The in-process `TrustedCallableAdapter` is for application-owned Python functions only; it is not an operating-system sandbox. `UntrustedCodeAdapter` refuses work. A container/VM sandbox, remote tracing and metrics exporter, OAuth credential vault, licensed SERP/backlink integrations, and automated GitHub/deployment actions are **Incoming development**.

## Existing product integration

- Existing SEO crawler, diagnostics, PageSpeed, Search Console CSV analysis, fix proposal generation, and competitor page fetches are registered as versioned tools and invoked through the shared executor from the current agents.
- Existing hash-bound SEO/content approval steps remain in the established request orchestrator. The generic tool workflow registry demonstrates a parallel Grok + CrUX evidence workflow and an administrator review pause.
- `POST /workspace` provides `tool_catalog`, `tool_history`, `ai_visibility_list`, `ai_visibility_observe`, `crux_query`, `tool_workflow_run`, and `tool_workflow_approve`. Every command begins with Supabase identity and workspace membership verification. Provider execution and approval actions require a workspace administrator.
- The current Tools panel shows domain/provider maturity, incoming-development labels, admin consent forms, recorded observations and workflow status. Seed/mock tool results are not displayed as production evidence.

## Provider readiness

Implemented adapters are xAI Grok web-search observation and Google CrUX query, subject to server configuration. Google Search Console CSV analysis and PageSpeed diagnostics are existing capabilities, not direct OAuth connectors. Direct Search Console OAuth, GA4, Bing Webmaster OAuth, other answer engines, licensed SERP and backlink providers, GitHub App/PR operations, and deployment-provider verification are **Incoming development** until authentication, permission scope, tests and an end-to-end authorized run exist.

Provider API references used for these adapters and readiness decisions: [xAI web search](https://docs.grok.com/developers/tools/web-search), [xAI citations](https://docs.grok.com/developers/tools/citations), [Chrome UX Report API](https://developer.chrome.com/docs/crux/api), and [PageSpeed Insights API](https://developers.google.com/speed/docs/insights/v5/get-started/).

## Frontend integration map

| Screen | Data and endpoint | Auth and permission | States and interactions |
|---|---|---|---|
| `/workspace/[workspaceKey]?area=tools` Search Intelligence panel | `tool_catalog` returns categories, tools, workflows and provider readiness; `ai_visibility_list` returns tenant observations | Next.js `command` server action requires active Supabase session and workspace assignment; Python rechecks membership. History is workspace-admin-only | Loading provider status, explicit incoming status, empty observation history, provider error, recorded observation and workflow approval pause |
| Search Intelligence provider forms | `ai_visibility_observe`, `crux_query`, `tool_workflow_run`, `tool_workflow_approve` | Workspace admin; explicit consent for external calls; UUID idempotency; approval token bound to current workflow step | Validation, waiting, success, safe provider failure, no CrUX record with unknown eligibility, human review and resume |
| Existing workspace request tools | Existing `create`, `list`, `view`, `decide`, `complete`, `retry`, `cancel`, `export` commands | Existing workspace role policy and request ownership; hash-bound approval for proposals | Existing loading, empty, review, running, failed and completed states remain intact |

See [Tool Development Guide](../backend/intelligence/TOOL_DEVELOPMENT.md) and [Tool Inventory](../backend/intelligence/TOOL_INVENTORY.md) for the extension workflow and maturity matrix.
