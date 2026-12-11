import Link from 'next/link';
import { loadWorkspaceArea, workspaceAccess } from '@/lib/workspace-data';
import { AREA_DETAILS, isWorkspaceArea, type WorkspaceArea } from '@/lib/workspaces';
import { DELIVERABLE_LABELS, TASK_LABELS } from '@/lib/workspace-policy';
import { WorkspaceState } from '../workspace-state';
import { RetryWorkspace } from '../retry-workspace';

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
  const area = isWorkspaceArea(search.area) ? search.area : 'overview';
  const page = typeof search.page === 'string' && /^[1-9][0-9]{0,2}$/.test(search.page) ? Number(search.page) : 1;
  const status = typeof search.status === 'string' ? search.status : undefined;
  const data = await loadWorkspaceArea(access, area, page, status);
  const href = (to: WorkspaceArea, toPage = 1, filter?: string) => {
    const query = new URLSearchParams({ area: to, org: workspace.organizationId });
    if (toPage !== 1) query.set('page', String(toPage));
    if (filter) query.set('status', filter);
    return `/workspace/${workspace.config.key}?${query}`;
  };

  return <section className="workspace-page">
    <header className="key-heading">
      <div>
        <p><Link href="/workspace">My Workspace</Link></p>
        <h1>{workspace.config.name}</h1>
        <p>{workspace.config.description}</p>
      </div>
    </header>
    <nav className="workspace-areas" aria-label="Workspace areas">
      {AREA_DETAILS.map(({ key, label }) =>
        <Link key={key} href={href(key)} aria-current={key === area ? 'page' : undefined}>{label}</Link>
      )}
    </nav>
    <section className="card workspace-state" aria-labelledby="area-heading">
      <h2 id="area-heading">{AREA_DETAILS.find((item) => item.key === area)?.label}</h2>
      {data.state === 'error' && <>
        <p role="alert">This workspace area could not be loaded.</p>
        <RetryWorkspace />
      </>}
      {data.state === 'tasks' && (data.tasks.length ? <ul className="workspace-records">
        {data.tasks.map((task) => <li key={task.id}>
          <h3>{task.title}</h3><p>{TASK_LABELS[task.status]}</p>
          {task.description && <p>{task.description}</p>}
          {task.due_at && <p>Due <time dateTime={task.due_at}>{task.due_at.slice(0, 10)}</time></p>}
        </li>)}
      </ul> : <p>No assigned tasks match this view. Ask your workspace lead about your next assignment.</p>)}
      {data.state === 'tasks' && area === 'overview' && <Link href={href('my-tasks')} className="btn">Open My Tasks</Link>}
      {data.state === 'deliverables' && (data.deliverables.length ? <ul className="workspace-records">
        {data.deliverables.map((item) => <li key={item.id}>
          <h3>{item.title}</h3>
          <p>{DELIVERABLE_LABELS[item.status]}</p>
          <p className="workspace-record-body">{item.body}</p>
          {item.approvals[0]?.comment && <p>Review feedback · {item.approvals[0].comment}</p>}
        </li>)}
      </ul> : <p>No deliverables match this view. Open My Tasks to review the work available to you.</p>)}
      {data.state === 'deliverables' && !data.deliverables.length && <Link className="btn btn-outline" href={href('my-tasks')}>Open My Tasks</Link>}
      {data.state === 'tools' && <>
        <p>Workspace-specific tools are pending configuration. Use Request Centre to submit and monitor a request brief.</p>
        <Link className="btn" href="/#requests">Open Request Centre</Link>
      </>}
      {'hasMore' in data && (page > 1 || data.hasMore) && <nav className="workspace-areas" aria-label="Page navigation">
        {page > 1 && <Link href={href(area, page - 1, status)}>Previous page</Link>}
        {data.hasMore && <Link href={href(area, page + 1, status)}>Next page</Link>}
      </nav>}
    </section>
  </section>;
}
