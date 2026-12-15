# NEXOpsFlow Tool Development Guide

This is the authoring contract for tools in `nexops.toolkit`. Tools are registered in application code, selected by a versioned key, and invoked through `ToolExecutor`. The executor never imports a module or evaluates a function name supplied by a user.

## Current execution boundaries

| Permission | Intended work | Enforcement |
|---|---|---|
| `workspace_read` | Tenant-scoped analysis and deterministic transforms | Requires the authenticated workspace command path; inputs and outputs are validated |
| `workspace_admin` | Workspace administration | Requires role `admin` |
| `external_consent` | Public network/provider reads | Requires explicit per-request consent; use bounded timeouts and public URL validation |
| `external_billable` | Metered third-party APIs | Requires workspace admin, explicit consent, server-only provider credential, and idempotency key at API boundary |
| `draft_proposal` | Produce a patch, content draft, or recommendation for review | Workflow definitions must put a human approval gate downstream; this permission cannot publish changes |
| `approved_write` | Apply an approved repository or production change | Requires workspace admin and an approval record/token; handlers should verify the exact reviewed revision |
| `untrusted_code` | User-supplied executable code | Refused until an isolated sandbox adapter is deployed |

Existing SEO crawl, diagnostics, PageSpeed, Search Console CSV analysis, fix proposals and competitor page tools are registered as `seo_<name>@1.0.0`; existing agent calls go through the same executor. The registered `search_observation@1.0.0` workflow runs Grok and CrUX in parallel, persists evidence, and pauses for an administrator's human review. The legacy request orchestrator still owns its existing hash-bound editorial and implementation approvals.

No new SQL migration is required. Execution, idempotency and workflow records use the existing organization-scoped `nexops.docs` store and its database RLS policy. Provider credentials are read only from server environment variables and are never stored in tool inputs, outputs or workspace settings.

## Add a tool

1. Define strict Pydantic input and output models. Bound strings, lists and numbers; reject invalid schemes and unknown fields where appropriate.
2. Write a deterministic handler. Use async `httpx` for remote services. Validate public destinations, disable redirects unless each hop is checked, set timeouts, and never log credentials or raw provider errors.
3. Register a `ToolDefinition` during application initialization with a stable name, semantic version, category, description, schemas, permission, timeout, idempotency declaration and retryable exception types.
4. Add provider configuration to `.env.example` using empty values only. Read credentials from server environment; never return them from catalog endpoints.
5. Add a test that mocks network transport and covers schema rejection, permissions, error redaction, tenant isolation and recorded evidence.
6. For multi-tool work, register a `ToolWorkflow` with explicit step dependencies and `$ref` input mappings. Independent ready steps execute concurrently. A `draft_proposal` step must lead to an `approval_required` gate. A write handler must require `approved_write` and verify its approval token against the reviewed revision.
7. Update `TOOL_INVENTORY.md`, this guide and `docs/frontend-backend-integration.md` with status, schemas, permissions, dependencies, tests, endpoints and UI states.

Example registration:

```python
class Input(BaseModel):
    url: str = Field(min_length=8, max_length=2048)

class Output(BaseModel):
    title: str
    observed_at: str

async def inspect(url: str) -> dict:
    # Use a guarded fetcher and return evidence with its observation time.
    ...

register_tool(
    engine.tool_registry,
    name="page_inspection",
    version="1.0.0",
    category=ToolCategory.TECHNICAL_SEO,
    description="Read the public title and record the observation time.",
    input_model=Input,
    output_model=Output,
    handler=inspect,
    permission=Permission.EXTERNAL_CONSENT,
    timeout_seconds=20,
)
```

The executor code does not change when a conforming tool is added. The tool still requires application registration and a registered workflow or authorized endpoint before users can invoke it.

## Workflow and approval behavior

Workflow definitions are immutable and versioned. Registry startup rejects duplicate versions, missing tools, invalid dependencies and cycles. The executor validates each tool's input and output, stores each step result and execution ID, runs independent ready steps concurrently, and stops at approval gates. A gate stores the proposed tool input and digest. Resume requires the matching token, administrator role, unchanged workflow inputs and unchanged proposal digest. `approved_write` runs only through this server-verified path and does not repeat successful provider steps. Idempotency keys are scoped to organization, actor and tool version. Only idempotent tools can retry, with a maximum of three attempts and declared retryable exceptions.

Repository changes must be presented as reviewable patches or branches. Production changes require an explicit approval record and the configured release authorization path. This SDK does not deploy, publish or write production data. A provider connector marked “Incoming development” is not executable.

## Observation and operations

Run history records the tool/version, actor, organization, status, input hash, output where needed for workflow handoff, timestamps, attempt count, error code and trace ID. Structured logs contain identifiers and error categories, not arbitrary request text, provider envelopes or secrets. The executor exposes process-local counters and duration totals; durable metrics export, distributed tracing backend, scheduled recovery and a remote OS/container sandbox remain **Incoming development**.

Run focused tests from `backend/intelligence` with the repository's Python environment:

```powershell
python -m pytest -q tests/test_toolkit.py
```

The test suite uses in-memory SQLite and mocked/local handlers; it makes no provider calls.
