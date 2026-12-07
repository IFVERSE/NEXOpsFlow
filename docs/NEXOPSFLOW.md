# NEXOpsFlow

**AI-assisted digital operations and growth management platform**

Simplify Work. Connect Teams. Accelerate Growth.

**Internship project**

Design and Development of NEXOpsFlow: An AI-Assisted Digital Operations, Workflow Automation and Growth Management Platform — An Examtice SEO Implementation Case Study.

- **Developer** · Full-Stack Developer Intern
- **Organization** · IRIS Tech and Media LTD
- **Initial implementation** · examtice.com

## Run and review

Use Node 22.18 or later. Run `npm ci`, then `npm run dev`. Open the URL printed in the terminal. Use Ctrl+K or Cmd+K to jump to a route, workspace, action, or task.

The public deployment opens a browser workspace with Examtice’s seven functional workspaces and a starter plan. Try creating a task, starting it, submitting a text deliverable, and requesting a revision or approving it. Create an organization in Administration to try the EdTech, software team, or agency template. Browser changes are specific to that browser. Shared accounts use Supabase when configured.

The Examtice audit and deployment handoff are under `/case-study`. The portable Examtice production package is in `nextjs/`. Its purpose and deployment instructions are in the [supervisor handoff](../README.md#start-here).

## Configure shared accounts and organizations

1. Create a Supabase project and apply [the platform migration](../supabase/migrations/202612070001_nexopsflow.sql) to a fresh database. Keep public signup disabled if the platform should be invitation-only. Provision users through Supabase Auth and give them a sign-in method supported by the app. The current screen uses email and password.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local` for local development and in Vercel before redeploying. Use the publishable key here.
3. Sign in under Administration. Create a shared organization and select the Examtice template to populate its workspaces. Shared tasks begin empty, and the browser pilot plan remains available in signed-out mode.
4. Add a user to an existing organization from a trusted administrative SQL session using the actual organization and Auth user IDs. Assign Contributors to the relevant workspace IDs. Admins and Supervisors can see every workspace within their organization.

```sql
insert into public.organization_members (org_id, user_id, role)
values ('<organization UUID>', '<Auth user UUID>', 'Contributor');

insert into public.workspace_members (org_id, workspace_id, user_id)
values ('<organization UUID>', '<workspace ID>', '<Auth user UUID>');
```

Use Supabase Auth accounts from two organizations when testing RLS. Confirm member access is limited to the intended organization, contributors can submit in assigned workspaces, and supervisors can approve or request revisions. Shared organization membership is currently administered in Supabase. PostgreSQL controls authorization, and workflow transition functions lock the task while updating its status and version history. [Supabase RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Configure research and analytics

Set `XAI_API_KEY` and `XAI_MODEL` in the server environment to enable Grok. Choose a model enabled for your account and check usage and pricing before enabling it. The research endpoint requires a signed-in organization member, accepts supplied evidence, and limits each user to five requests per hour. The returned brief is a draft for human verification. [xAI API pricing](https://docs.x.ai/developers/pricing)

Performance Analytics charts actual workflow records. Search Console and GA4 are shown as unconnected. OAuth and external ingestion, scheduled workflow automation, file uploads, and reviewer notifications are future work.

## Source map

| Path | Responsibility |
| --- | --- |
| `app/` | Next.js routes, visual layout, case study and server-side research endpoint |
| `platform/catalog.ts` | Brand, module names, workflow stages and organization templates |
| `platform/model.ts` | Zod validation, initial browser plan and workflow transitions |
| `platform/cloud.ts` and `supabase/migrations/` | Shared data access, authenticated organization boundaries and versioned reviews |
| `nextjs/`, `audits/`, `scripts/` | Portable Examtice production handoff and evidence |

Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` before deploying. The Vercel project uses the Next.js preset and the server route for Grok. The established GitHub repository and Vercel hostname remain the deployment entry points.
