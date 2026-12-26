import Link from 'next/link';
import { Suspense } from 'react';
import { NavigationLink } from '@/components/ui/navigation-link';
import { Skeleton } from '@/components/ui/skeleton';
import { RouteTransition } from '@/components/ui/route-transition';
import { OverlayButton } from '@/components/ui/overlay-button';
import { loadWorkspaceArea, workspaceAccess } from '@/lib/workspace-data';
import { AREA_DETAILS, isWorkspaceArea, type WorkspaceArea } from '@/lib/workspaces';
import { canReview, canTransition, DELIVERABLE_LABELS, TASK_LABELS } from '@/lib/workspace-policy';
import { applyWorkspaceAction, toggleTaskStatus } from '../actions';
import { DeliverableForm, QuickWorkspaceAction, ReviewForm, TaskStatusAction } from '../workspace-forms';
import { WorkspaceGuide } from '../workspace-guide';
import { WorkspaceState } from '../workspace-state';
import { RetryWorkspace } from '../retry-workspace';
import AgentPanel from '../agent-panel';
import {access as reviewAccess} from '../../seo-review/data';
import { WorkspaceOverviewBento } from './overview-bento';
import { WorkspaceFiles } from '../workspace-files';
import { WorkspaceSandbox } from '../workspace-sandbox';

type Search = Record<string, string | string[] | undefined>;

export default async function WorkspacePage({ params, searchParams }: {
  params: Promise<{ workspaceKey: string }>;
  searchParams: Promise<Search>;
}) {
  const [{ workspaceKey }, search] = await Promise.all([params, searchParams]);
  const org = typeof search.org === 'string' ? search.org : undefined;
  const access = await workspaceAccess(workspaceKey, org);
  if (access.state !== 'ready') return <WorkspaceState state={access.state} />;
  const { workspace } = access;
  const review=await reviewAccess();
  const area = isWorkspaceArea(search.area) ? search.area : 'overview';
  const page = typeof search.page === 'string' && /^[1-9][0-9]{0,2}$/.test(search.page) ? Number(search.page) : 1;
  const status = typeof search.status === 'string' ? search.status : undefined;
  const areaData = loadWorkspaceArea(access, area, page, status);
  const sites=area==='tools'&&workspace.role==='admin' ? await access.supabase.from('website_assets')
    .select('id,domain').eq('workspace_id',workspace.id).gt('verified_until',new Date().toISOString()) : null;
  const href = (to: WorkspaceArea, toPage = 1, filter?: string) => {
    const query = new URLSearchParams({ area: to, org: workspace.organizationId });
    if (toPage !== 1) query.set('page', String(toPage));
    if (filter) query.set('status', filter);
    return `/workspace/${workspace.config.key}?${query}`;
  };

  return <section className="workspace-page">
    <header className="key-heading">
      <div>
        <p><NavigationLink href="/workspace">My Workspace</NavigationLink></p>
        <h1>{workspace.config.name}</h1>
        <p>{workspace.config.description}</p>
        {workspace.organizationName && <p>{workspace.organizationName}</p>}
      </div>
    </header>
    <nav className="workspace-areas" aria-label="Workspace areas">
      {AREA_DETAILS.map(({ key, label }) =>
        <NavigationLink key={key} href={href(key)} aria-current={key === area ? 'page' : undefined}>{label}</NavigationLink>
      )}
    </nav>
    <Link className="btn btn-outline" href={'/workspace/websites?workspace='+workspace.id}>Manage websites</Link>
    {review.state==='ready' && review.team.id===workspace.id && <Link className="btn" href="/seo-review">Review staged files</Link>}
    {sites?.error&&<p role="alert">Website verification status unavailable.</p>}
    <AgentPanel key={workspace.id} workspace={workspace.id} role={workspace.role} area={area} sites={sites?.data??[]} />
    <Suspense key={`${workspace.id}:${area}:${page}:${status ?? ''}`} fallback={<WorkspaceAreaLoading area={area} />}>
      <RouteTransition><WorkspaceAreaContent access={access} area={area} page={page} status={status} href={href} areaData={areaData} /></RouteTransition>
    </Suspense>
  </section>;
}

function WorkspaceAreaLoading({ area }: { area: WorkspaceArea }) {
  return <section className="card workspace-state workspace-area-card" aria-busy="true">
    <h2>{AREA_DETAILS.find((item) => item.key === area)?.label}</h2>
    <p role="status">Loading workspace area…</p>
    <Skeleton width="100%" height="6rem" />
  </section>;
}

async function WorkspaceAreaContent({ access, area, page, status, href, areaData }: {
  access: Extract<Awaited<ReturnType<typeof workspaceAccess>>, { state: 'ready' }>;
  area: WorkspaceArea;
  page: number;
  status?: string;
  href: (area: WorkspaceArea, page?: number, filter?: string) => string;
  areaData: ReturnType<typeof loadWorkspaceArea>;
}) {
  const data = await areaData;
  const { workspace } = access;
  const action = applyWorkspaceAction.bind(null, workspace.config.key, workspace.organizationId);
  return <>
    {area === 'overview' && <WorkspaceOverviewBento access={access} href={(to) => href(to)} />}
    <section className="card workspace-state workspace-area-card" aria-labelledby="area-heading">
      <h2 id="area-heading">{AREA_DETAILS.find((item) => item.key === area)?.label}</h2>
      {(area === 'my-tasks' || area === 'deliverables') && data.state !== 'error' && <OverlayButton title="Filter by status" closeOnLink>
        <nav className="workspace-areas" aria-label="Status filters">
          <NavigationLink href={href(area)} aria-current={!status ? 'page' : undefined}>All</NavigationLink>
          {Object.entries(area === 'my-tasks' ? TASK_LABELS : DELIVERABLE_LABELS).map(([key, label]) =>
            <NavigationLink key={key} href={href(area, 1, key)} aria-current={key === status ? 'page' : undefined}>{label}</NavigationLink>
          )}
        </nav>
      </OverlayButton>}
      {data.state === 'error' && <>
        <p role="alert">This workspace area could not be loaded.</p>
        <RetryWorkspace />
      </>}
      {data.state === 'tasks' && (data.tasks.length ? <ul className="workspace-records">
        {data.tasks.map((task) => <li key={task.id}>
          <h3 tabIndex={-1}>{task.title}</h3>
          {area === 'overview' && <p>{TASK_LABELS[task.status]}</p>}
          {task.description && area === 'overview' && <p>{task.description}</p>}
          {task.due_at && <p>Due <time dateTime={task.due_at}>{task.due_at.slice(0, 10)}</time></p>}
          {task.description && area === 'my-tasks' && <OverlayButton title={`Details for ${task.title}`}>
            <p>{task.description}</p>
          </OverlayButton>}
          {area === 'my-tasks' && <TaskStatusAction
            action={toggleTaskStatus.bind(null, workspace.config.key, workspace.organizationId, task.id)}
            task={{ status: task.status, revision: task.status_revision, previous: task.status_before_completion }}
            labels={TASK_LABELS}
          />}
        </li>)}
      </ul> : <p>No assigned tasks match this view. Ask your workspace lead about your next assignment.</p>)}
      {data.state === 'tasks' && area === 'overview' && <NavigationLink href={href('my-tasks')} className="btn">Open My Tasks</NavigationLink>}
      {data.state === 'tasks' && area === 'my-tasks' && !data.tasks.length && <NavigationLink href={href('tools')} className="btn btn-outline">View workspace tools</NavigationLink>}
      {data.state === 'deliverables' && <details className="workspace-create">
        <summary>New deliverable</summary>
        <DeliverableForm action={action} id={crypto.randomUUID()} />
      </details>}
      {data.state === 'deliverables' && (data.deliverables.length ? <ul className="workspace-records">
        {data.deliverables.map((item) => <li key={item.id}>
          <h3 tabIndex={-1}>{item.title}</h3>
          <p aria-live="polite">{DELIVERABLE_LABELS[item.status]}</p>
          <p className="workspace-record-body">{item.body}</p>
          {item.approvals[0]?.comment && <p>Review feedback · {item.approvals[0].comment}</p>}
          {item.submitted_by === access.userId && canTransition(item.status, 'submitted') && <details>
            <summary>Edit deliverable</summary>
            <DeliverableForm action={action} id={item.id} existing={{ title: item.title, body: item.body }} />
          </details>}
          {canReview(workspace.role, access.userId, item.submitted_by) && item.status === 'submitted' &&
            <QuickWorkspaceAction action={action} id={item.id} />}
          {canReview(workspace.role, access.userId, item.submitted_by) && item.status === 'in_review' && <OverlayButton title="Review deliverable">
            <ReviewForm action={action} id={item.id} />
          </OverlayButton>}
        </li>)}
      </ul> : <p>No deliverables match this view. Use New deliverable to save a draft or submit work.</p>)}
      {data.state === 'tools' && <>
        <WorkspaceFiles workspace={workspace.id} userId={access.userId} role={workspace.role} />
        <WorkspaceSandbox />
        <p className="mt-5">Use Request Centre to submit and monitor longer-running AI work requests.</p>
        <Link prefetch={false} className="btn" href="/#requests">Open Request Centre</Link>
      </>}
      {'hasMore' in data && (page > 1 || data.hasMore) && <nav className="workspace-areas" aria-label="Page navigation">
        {page > 1 && <NavigationLink href={href(area, page - 1, status)}>Previous page</NavigationLink>}
        {data.hasMore && page < 999 && <NavigationLink href={href(area, page + 1, status)}>Next page</NavigationLink>}
      </nav>}
    </section>
    {area === 'overview' && <WorkspaceGuide workspace={{
      name: workspace.config.name,
      role: workspace.role,
      firstTask: data.state === 'tasks' ? data.tasks[0]?.title : undefined,
      tasksHref: href('my-tasks'),
      deliverablesHref: href('deliverables'),
    }} />}
  </>;
}
