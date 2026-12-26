# Supabase history, private files and safe execution

This increment keeps the authenticated JSON deliverable download from PR #23 intact and adds three separate capabilities: migration helpers for local history, private workspace file storage, and a browser-only JavaScript sandbox.

## 1. Where recent requests are stored today

There are two different local SQLite stores; do not confuse them:

- **Request Centre local adapter:** `NEXOPS_DEV_DB`, default `.nexops/operations.sqlite3`. It is used only when local execution is explicitly enabled during development. The hosted Request Centre path already reads and writes `public.operational_requests`, `public.workflow_runs`, `public.tool_runs`, `public.execution_deliverables` and `public.execution_events` in Supabase.
- **NEXOps engine store:** `nexops.db` is the standalone engine's fallback when no Postgres URL is set. The hosted workspace API requires `NEXOPS_DATABASE_URL` or `DATABASE_URL`; it does not silently fall back to a local SQLite file. Engine records live in the private `nexops` schema (documents, events, jobs and memberships).

Use the matching import command only if the corresponding local SQLite file actually exists. Both commands open the source read-only and never delete it.

## 2. Import local Request Centre history

The local Request Centre has no account or organization identity. You must explicitly choose the Supabase organization and authenticated user that should own these imported requests. The user must already be a member of that organization.

Apply all repository Supabase migrations first, then from `backend/intelligence` set an admin-only PostgreSQL connection in your shell (not in browser variables or a committed file):

```powershell
$env:DATABASE_ADMIN_URL = "YOUR_SUPABASE_POSTGRES_ADMIN_CONNECTION"
python -m nexops migrate-operations-sqlite --source ../../.nexops/operations.sqlite3 --organization-id YOUR_ORG_UUID --user-id YOUR_AUTH_USER_UUID --dry-run
```

Review the counts. If the source path differs, use the actual value configured by `NEXOPS_DEV_DB`. If the dry run succeeds and the mapping is correct, repeat the command without `--dry-run`.

The import preserves request/run IDs, request titles and descriptions, priority, creation times, workflow steps, generated brief content and event timestamps. It is idempotent and uses a private import ledger for events. A local submission that already exists in Supabase under the same organization/user but with a different request ID is reported as a duplicate and skipped; it is not silently merged into a potentially different hosted run.

## 3. Import legacy NEXOps engine history

Only use this for a standalone engine SQLite database containing the legacy `docs`, `events`, `jobs` and `members` tables:

```powershell
python -m nexops migrate-sqlite --source PATH_TO_nexops.db --dry-run
python -m nexops migrate-sqlite --source PATH_TO_nexops.db
```

This import is also read-only on the source. Existing documents and memberships are not overwritten; existing jobs are not reset. Imported unfinished jobs are re-queued without restoring old worker leases. Imported audit events are appended to the destination organization's hash chain, and their source hashes are recorded to prevent re-import duplicates.

The Render runtime must continue using the restricted `nexops_worker` database role through `NEXOPS_DATABASE_URL`. Use `DATABASE_ADMIN_URL` only from a trusted operator shell for migrations and one-time imports.

## 4. Private workspace file storage

Migration: `supabase/migrations/20261226100000_private_workspace_files.sql`.

- Creates the private `nexops-workspace-files` bucket and `public.workspace_files` metadata table.
- Every object path starts with its workspace UUID; Storage and table policies check the signed-in user's workspace membership.
- Uploads are limited to 20 MiB and an allowlist of document, source, image, audio, video and ZIP extensions.
- Downloads are streamed through same-origin authenticated routes; files are never exposed through public bucket URLs.
- Only the uploader or a workspace admin can delete a file.
- Uploaded file contents are not executed by the API.

The application exposes upload, list, download and delete actions under Workspace → Tools. Supabase Free currently includes 1 GB of file storage; this is a shared project quota, not unlimited storage. Keep large video assets elsewhere and upload only working files needed by the workspace.

## 5. Browser sandbox

The Workspace Tools panel includes a JavaScript snippet runner. Code runs in a Worker inside a sandboxed, opaque-origin iframe; network APIs are blocked and the code is never sent to the Render API or executed on the production host. The initial limits are 20,000 characters and three seconds.

This is a safe starter for JavaScript snippets, not a full cloud IDE or build farm. It does not provide Node.js, npm, Python, arbitrary filesystem access, package installation, persistent terminals or server-side builds. Those features require a separately isolated execution host/runtime with resource limits and no production secrets. Do not add arbitrary subprocess execution to the Render web service.

## 6. Free deployment reality

The application can be previewed with free-tier resources, but free plans are not equivalent to an always-on commercial production platform:

- Supabase Free includes 500 MB database size and 1 GB file storage, and projects can pause after a week of inactivity.
- Render Free web services sleep after 15 minutes without inbound traffic, can take about a minute to wake, and have ephemeral local filesystems. Never keep user files or the only copy of a database on the Render filesystem.
- Vercel Hobby is documented for personal/non-commercial use. Check the plan terms before using it for Iris Tech & Media's commercial service.

No billing, paid subscription or automatic plan upgrade is part of this implementation. Keep the live preview on free tiers only if their current limits and terms fit the intended use. For dependable commercial production, use a plan whose terms permit business use and whose compute/storage do not sleep or discard local data.

## 7. Deployment checklist

1. Apply the new Supabase migration in order with the Supabase CLI or SQL editor.
2. Confirm the private bucket exists and the storage/table policies are active.
3. Set `NEXOPS_DATABASE_URL` in Render to the restricted Supabase Postgres login; keep `DATABASE_ADMIN_URL` out of Render runtime variables.
4. Deploy the branch preview and test upload, list, download and delete with two different workspace members.
5. Run both SQLite imports in dry-run mode first. Supply the correct organization and user UUIDs for Request Centre history.
6. Run the backend tests and Next.js typecheck/build before merging.
7. Merge to the production branch only after review and after confirming the Vercel/Render plan terms and Supabase quotas are suitable.
