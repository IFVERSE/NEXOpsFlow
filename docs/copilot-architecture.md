# NEXOpsFlow Copilot

## Request path

The landing page presents the Public Copilot as its first action and loads the chat interface only when a visitor opens it. The browser sends messages to the same-origin Next.js route `POST /api/public/copilot`, which applies an origin check, bounds the body, and forwards to the existing Render API at `POST /copilot/public/chat`. The Python `PublicCopilot` service uses the shared LLM client with Groq selected explicitly. It receives only the current visitor message; no conversation history is saved or sent to the provider. The read-only public scan interface is also loaded on demand.

Authenticated workspace chat remains in the existing Python `Engine.chat()` path behind `POST /workspace` with action `ask`. The Next.js server action verifies a Supabase session and selected workspace; Render checks the bearer identity and workspace membership again before reading request state. Request creation, task execution, protected approvals, and deliverable access continue to use their existing workspace-scoped Python services and persisted records.

The signed visitor IP headers use the existing Vercel-to-Render `NEXOPS_ANALYSIS_KEY` shared secret. Render verifies the signature before applying a process-local per-IP rate limit. The address is hashed for limiter keys and is not returned or logged. `render.yaml` does not declare a shared Redis or Key Value store, so the Copilot applies a conservative limit of six requests per minute per verified visitor address on each instance. This is not a distributed quota; edge/WAF limits or an existing shared store are needed before relying on a global limit across multiple instances.

## Anonymous boundary

Anonymous Copilot requests can ask general product questions, validate bounded JSON, and check URL syntax. The JSON check parses and formats data without evaluation. The URL check does not fetch the destination and does not establish site ownership. The model has no tools, workspace context, database connection, or shell. The service contacts only its configured Groq API; it does not let a visitor trigger arbitrary network requests. It cannot submit, approve, deploy, or execute work.

Public requests accept only the documented chat and quick-check fields. Pydantic rejects extra fields such as a workspace, tool, or execution selector. A protected request expressed in chat text does not grant permission or dispatch work; authenticated workspace APIs independently verify the Supabase identity, workspace membership, role and any approval record. Public conversation messages are held only in browser memory and are not persisted. Chat text is not evidence that a workflow ran.

## Groq configuration

Python reads the existing server-only environment variables:

| Variable | Purpose |
| --- | --- |
| `LLM_PROVIDER` | Must be `groq` for the public Copilot brain. |
| `GROQ_API_KEY` | Groq credential, stored only in the backend runtime secret manager. |
| `GROQ_FREE_TIER_ONLY` | Set to `1` only when the Groq organization is confirmed to be on its Free plan. Enables Groq while keeping paid inference disabled. |
| `LLM_ALLOW_PAID` | Must remain `0` for this zero-cost implementation. Paid inference stays disabled; `1` is not used for the free-tier path. |
| `LLM_MODEL` | Optional Groq model override; defaults to the existing shared client model. |
| `NEXOPS_ANALYSIS_KEY` | Existing shared Vercel/Render signing secret used for forwarded visitor IP validation; never send it to the browser. |

A GitHub Actions secret is available only to authorized workflow runs and does not configure the Render service. Put the Groq key in Render's existing `NEXOpsFlow` service environment through Render's secret settings; keep it out of Git, logs, Vercel browser variables, and command-line arguments. The Render Blueprint keeps provider selection unset and paid inference disabled by default. Free-tier mode must only be enabled after confirming the key belongs to a Free-plan Groq organization; quotas can cause temporary 429/unavailable responses and this code does not change Groq account billing. This implementation does not modify production environment values.

## Validation and limits

The public endpoint caps message length at 1,200 characters, check input at 12,000 characters, proxy body size at 64 KiB, and requests at six per minute per verified visitor address per process. The Python provider call has a 32-second route timeout and the Next.js proxy has a 35-second timeout. Provider errors and timeouts return an unavailable response without logging message contents or secrets. Credential-shaped visitor input is blocked before provider submission, and credential-shaped provider output is redacted.

The Copilot does not persist public request drafts, and the public endpoint does not create a tenantless workflow row. Actual request submission therefore requires sign-in and a workspace. Arbitrary code execution remains disabled because this repository does not provide an isolated public execution sandbox. Safe JSON and URL syntax checks run as bounded deterministic Python functions.
