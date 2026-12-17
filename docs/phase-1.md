# Phase 1 workspace and website setup

Use a Supabase project with email confirmation enabled. The workspace and website migration `20261213090526_workspace_websites.sql` has been applied to the connected production project. It creates no users and grants no existing customer ownership. Existing sites need DNS verification before the protected hosted operations can run again.

## Web

Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY for Supabase Auth. Configure the allowed sign-in and password-reset redirect URLs for the web origin in Supabase. Set server-only NEXOPS_WORKER_URL to the Render FastAPI HTTPS origin, or http://127.0.0.1:8080 for local development. Keep NEXOPS_LOCAL_EXECUTION off for hosted authentication tests. NEXOPS_ORGANIZATION_ID is an optional Studio default. Selecting a workspace organization overrides this preference, and the data queries still enforce the signed-in user's memberships. See [Render worker deployment](render-worker.md) for the full Vercel and Render configuration.

## Verification service

Use Python 3.13 and install backend/worker-requirements.txt. Supply SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY only to the backend. They must point to the same project as the web client. The service role is used only on the server. Run the following from the repository root.

```powershell
python -m uvicorn workspace_api:app --app-dir backend --host 127.0.0.1 --port 8080
```

Omit DATABASE_URL for a verification-only server. The existing workflow worker requires DATABASE_URL and its own runtime settings. No LLM key, GitHub credential or integration token is needed for onboarding. No integration tokens are stored by this feature. Keep the existing tenant-specific background queues separate. Set SEO_REVIEW_WORKSPACE_ID to the assigned workspace UUID to enable existing scheduled pack checks after verification. No legacy pack is assigned to newly created workspaces.

## Ownership lifecycle

1. Sign up, confirm the email address and sign in. Choose a new organization or one you administer. Give the workspace a name and choose an existing type. Each type can be created once per organization.
2. Register an exact public DNS host, such as www.example.com. Apex and www require separate proofs. Use ASCII DNS labels. No IP literals, credentials, subpaths, ports or wildcard records.
3. Publish the displayed TXT value at _nexopsflow followed by a dot and the hostname. A provider that automatically appends the zone expects only the relative record name.
4. Select Verify DNS. The server checks membership, reserves a check in Postgres and resolves TXT, A and AAAA using the server resolver. Missing proof, private addresses and empty address sets do not grant ownership. The server never fetches website content to verify ownership.
5. Each asset allows one attempt per 30 seconds. Successful verification consumes the nonce and lasts 30 days. Renewal requires a new TXT value. Removing DNS proof does not revoke the existing 30-day grant immediately. Keep the resolver and worker clock trusted.

## Boundaries

The authenticated platform and its Render hosted worker are the protected entry points. The standalone developer CLI and local intelligence sandbox are independent tools and do not consult Supabase ownership. Do not expose them as tenant APIs. Phase 1 does not enable automatic publishing or grant ownership of previously uploaded sites.
