# Iris Tech & Media — open Copilot workspace

## Product seed
Examtice is preloaded as the organisation's launched flagship web application:
https://www.examtice.com/ (alias: https://examtice.com/). The seed records the product
stage, but deliberately does not claim that DNS, domain ownership or a live security
verification has been completed. A runtime scan records reachability separately.

## Access model
- Visitors may use the public request/intake experience without supervisor approval.
- A verified Supabase email is granted Iris Tech & Media workspace membership only
  after the super-admin enables that email in the workspace access allowlist.
- The access allowlist is not the same as an admin account. Allowed users receive
  the least-privileged `requester` role.
- Revocation removes memberships provisioned by the allowlist. It does not delete
  personal deliverables or unrelated manually provisioned memberships.
- Protected actions (production deploys, protected branch writes, secret access,
  destructive database actions) remain approval-gated.
- Never expose another user's work or company secrets to an anonymous guest session.

## Free-first execution policy
NEXOpsFlow must remain usable without a paid model key. Deterministic checks and
local execution are the baseline. Ollama is the preferred no-metered-inference option
when a local model is installed. Hosted providers must be explicitly configured and
must never be silently invoked. When no model is available, show a clear capability
fallback instead of pretending generated code or a build exists.

A public, pre-membership execution endpoint must use an isolated ephemeral workspace,
strict request/time/size limits, no organization credentials, no Git push/deploy tools,
and a safe file artifact allowlist. It must not reuse the shared Iris organisation
context. This patch does not expose arbitrary shell execution to anonymous users.

## Brand intelligence
`nexops.brand_profile.extract_brand` fetches public HTML and extracts candidate logo,
favicon, metadata, colours, fonts and headings. It does not run page JavaScript or
claim to compute browser-rendered styles. A browser-based audit is needed for exact
computed styles, responsive behavior, dynamic components and interaction states.
Review extracted values before adopting them as canonical design tokens.

## Deployment
1. Apply the branch changes and run the Python test suite.
2. Deploy the API and configure the existing Supabase URL/anon key.
3. Set `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` through the deployment secret store.
4. Sign in to `/admin`, change the initial password, then use `/api/admin/access`
   to toggle verified email addresses.
5. Run the first Examtice brand scan and review its extracted candidates.
6. Keep public guest code execution disabled until the isolated artifact runner,
   rate limiting, quotas and abuse monitoring have been implemented and tested.
