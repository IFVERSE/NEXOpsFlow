'use server';

import { randomUUID } from 'node:crypto';
import defaultProduct from '@/backend/intelligence/nexops/default_product.json';
import { canReviewSeo } from '@/lib/platform-access';
import { workspaceMemberships } from '@/lib/workspace-data';
import { command } from '../workspace/agent';

export async function createExamticeSeoTask() {
  if (!await canReviewSeo()) return { error: 'Sign in with a Super Admin account to create an Engineering task.' };
  const access = await workspaceMemberships();
  if (access.state !== 'ready') return { error: 'Sign in again to create the Engineering task.' };
  const workspace = access.memberships.find((member) => member.config.key === 'workspace-7' && member.role === 'admin');
  if (!workspace) return { error: 'Engineering workspace admin access is required to create this task.' };

  const { data, error } = await access.supabase.rpc('studio_create_task', {
    p_organization_id: workspace.organizationId,
    p_workspace_key: 'engineering',
    p_title: 'Validate Examtice exam page canonical and rendered content',
    p_description: [
      `Source: authorized read-only live crawl of ${defaultProduct.canonical_url}exams/6a03134b46e9a202c00bd473 on 2026-12-18.`,
      'Observed: HTTP 200 after redirect to www; declared canonical points to /exams/independent-national-electoral-commission-inec, a different path. The raw HTML response contained no H1 and 7 words. JavaScript was not rendered, so this does not establish the visible page content or prove a defect.',
      'Action: inspect the rendered page and route data; confirm whether these URLs represent the same exam. If they do, correct the canonical/route mapping and make the primary heading and useful page content available to crawlers. Check sitemap and internal links, deploy only after review, then recrawl.',
      'Constraint: DNS was not changed. This report task does not publish or edit the Examtice website.',
    ].join('\n\n'),
    p_due_date: null,
  });
  if (error || !data) return { error: 'The task could not be recorded. Check Engineering workspace task access and retry.' };
  return { taskId: data, href: `/workspace/engineering?org=${workspace.organizationId}&area=my-tasks` };
}

export async function startExamticeLcpAudit(form: FormData) {
  if (form.get('authorized') !== 'yes') return { error: 'Confirm site authorization before starting the crawl.' };
  const access = await workspaceMemberships();
  if (access.state !== 'ready') return { error: 'Sign in again to access the audit workflow.' };
  const workspace = access.memberships.find((member) => member.config.key === 'workspace-7' && member.role === 'admin');
  if (!workspace) return { error: 'Engineering workspace admin access is required. Open Workspaces to select the assigned Engineering workspace.' };

  const { data: sites, error } = await access.supabase.from('website_assets')
    .select('id,domain,verified_until')
    .eq('workspace_id', workspace.id)
    .in('domain', [defaultProduct.canonical_host, ...defaultProduct.aliases]);
  if (error) return { error: 'Could not load the registered Examtice site. Retry from the Engineering workspace.' };
  const site = sites?.find((item) => item.verified_until && Date.parse(item.verified_until) > Date.now());
  if (!site) return {
    error: `Register and verify ${defaultProduct.canonical_host} or one of its aliases before starting this scan.`,
    verificationHref: `/workspace/websites?workspace=${workspace.id}`,
  };

  const result = await command(workspace.id, {
    action: 'create', kind: 'seo_audit', consent: true, asset: site.id,
    target_url: `https://${site.domain}/exams/6a03134b46e9a202c00bd473`,
    submission: randomUUID(), value: `Investigate the reported mobile LCP/Core Web Vitals issue and review the recently active exam page ${defaultProduct.canonical_url}exams/6a03134b46e9a202c00bd473. Record observed crawl findings, PageSpeed data, and evidence gaps. Do not publish or change the website.`,
  });
  if (result.error || !result.data?.id) return { error: result.error ?? 'The audit request was not accepted.' };
  return { runId: result.data.id, href: `/workspace/${workspace.config.key}?org=${workspace.organizationId}&area=tools` };
}
