# NEXOpsFlow Copilot

## Request path

The public landing page renders the Copilot before the existing public scan. Its browser component sends messages to the same-origin Next.js route `POST /api/public/copilot`, which applies an origin check, bounds the body, and forwards to the existing Render API at `POST /copilot/public/chat`. The Python `PublicCopilot` service uses the shared LLM client with Groq selected explicitly. It receives only the current visitor message; no conversation history is saved or sent to the provider.

Authenticated workspace chat remains in the existing Python `Engine.chat()` path behind `POST /workspace` with action `ask`. The Next.js server action verifies a Supabase session and selected workspace; Render checks the bearer identity and workspace membership again before reading request state. Request creation, task execution, protected approvals, and deliverable access continue to use their existing workspace-scoped Python services and persisted records.

The signed visitor IP headers use the existing Vercel-to-Render `NEXOPS_ANALYSIS_KEY` shared secret. Render verifies the signature before applying a process-local per-IP rate limit. The address is hashed for limiter keys and is not returned or logged. The limiter is an abuse guard for a single process, not a distributed quota; add edge/WAF limits before scaling public inference across multiple instances.

## Anonymous boundary

Anonymous Copilot requests can ask general product questions, prepare a textual request draft, validate bounded JSON, and check URL syntax. The JSON check parses and formats data without evaluation. The URL check does not fetch the destination and does not establish site ownership. The model has no tools, workspace context, database connection, or shell. The service contacts only its configured Groq API; it does not let a visitor trigger arbitrary network requests. It cannot submit, approve, deploy, or execute work.

When a visitor asks to submit or run protected work, the service returns the draft and directs them to sign in. A visitor can copy the draft into an authenticated workspace. The existing workspace endpoint continues to verify Supabase identity and workspace membership, and its existing role and approval checks still govern actual workflow actions. Public conversation messages are held only in browser memory and are not persisted.

## Groq configuration

Python reads the existing server-only environment variables:

| Variable | Purpose |
| --- | --- |
| `LLM_PROVIDER` | Must be `groq` for the public Copilot brain. |
| `GROQ_API_KEY` | Groq credential, stored only in the backend runtime secret manager. |
| `LLM_ALLOW_PAID` | Must be `1` to allow metered provider calls. Keep `0` to disable inference and use the explicit unavailable response. |
| `LLM_MODEL` | Optional Groq model override; defaults to the existing shared client model. |
| `NEXOPS_ANALYSIS_KEY` | Existing shared Vercel/Render signing secret used for forwarded visitor IP validation; never send it to the browser. |

A GitHub Actions secret is available only to authorized workflow runs and does not configure the Render service. Put the Groq key in Render's existing `NEXOpsFlow` service environment through Render's secret settings; keep it out of Git, logs, Vercel browser variables, and command-line arguments. The Render Blueprint declares the secret name but keeps provider selection unset and paid inference disabled by default. This implementation does not modify production environment values.

## Validation and limits

The public endpoint caps message length at 1,200 characters, check input at 12,000 characters, proxy body size at 64 KiB, and requests at 12 per minute per verified visitor address per process. The Python provider call has a 32-second route timeout and the Next.js proxy has a 35-second timeout. Provider errors and timeouts return an unavailable response without logging message contents or secrets.

The Copilot does not persist public request drafts, and the public endpoint does not create a tenantless workflow row. Actual request submission therefore requires sign-in and a workspace. Arbitrary code execution remains disabled because this repository does not provide an isolated public execution sandbox. Safe JSON and URL syntax checks run as bounded deterministic Python functions.
