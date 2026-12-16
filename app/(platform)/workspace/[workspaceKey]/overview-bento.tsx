import Link from 'next/link';
import type { workspaceAccess } from '@/lib/workspace-data';

type Access = Extract<Awaited<ReturnType<typeof workspaceAccess>>, { state: 'ready' }>;

function metric(value: number | null) {
  return value === null ? 'Unavailable' : new Intl.NumberFormat().format(value);
}

export async function WorkspaceOverviewBento({ access, href }: {
  access: Access;
  href: (area: 'my-tasks' | 'deliverables' | 'tools') => string;
}) {
  const { supabase, userId, workspace } = access;
  const [tasks, inReview, approved, runs] = await Promise.all([
    supabase.from('tasks').select('id,title,status,due_at')
      .eq('workspace_id', workspace.id).eq('assigned_to', userId)
      .in('status', ['open', 'in_progress']).order('priority', { ascending: false })
      .order('due_at', { ascending: true }).limit(4),
    supabase.from('deliverables').select('id', { count: 'exact', head: true })
      .eq('workspace_id', workspace.id).in('status', ['submitted', 'in_review']),
    supabase.from('deliverables').select('id', { count: 'exact', head: true })
      .eq('workspace_id', workspace.id).eq('status', 'approved'),
    supabase.from('workflow_runs').select('id,status,created_at,request:operational_requests!inner(title,organization_id)')
      .eq('request.organization_id', workspace.organizationId).order('created_at', { ascending: false }).limit(4),
  ]);
  const taskRows = tasks.error ? null : tasks.data;
  const runRows = runs.error ? null : runs.data;

  return <section className="workspace-bento" aria-label="Workspace command center">
    <article className="workspace-bento-card workspace-bento-intro">
      <p className="workspace-bento-eyebrow">WORKSPACE OVERVIEW</p>
      <h2>Your work, in one place</h2>
      <p>Live counts from the tasks and deliverables you can access.</p>
      <Link className="workspace-bento-action" href={href('tools')}>Open workspace tools <span aria-hidden="true">↗</span></Link>
    </article>

    <Link className="workspace-bento-card workspace-bento-metric" href={href('my-tasks')}>
      <span className="workspace-bento-eyebrow">YOUR OPEN TASKS</span>
      <strong>{metric(taskRows?.length ?? (tasks.error ? null : 0))}</strong>
      <span>Assigned tasks in progress or open</span>
    </Link>
    <Link className="workspace-bento-card workspace-bento-metric" href={href('deliverables')}>
      <span className="workspace-bento-eyebrow">AWAITING REVIEW</span>
      <strong>{metric(inReview.error ? null : inReview.count ?? 0)}</strong>
      <span>Submitted or in review</span>
    </Link>
    <Link className="workspace-bento-card workspace-bento-metric" href={href('deliverables')}>
      <span className="workspace-bento-eyebrow">APPROVED DELIVERABLES</span>
      <strong>{metric(approved.error ? null : approved.count ?? 0)}</strong>
      <span>Recorded in this workspace</span>
    </Link>

    <article className="workspace-bento-card workspace-bento-list">
      <div className="workspace-bento-heading"><div><p className="workspace-bento-eyebrow">NEXT UP</p><h3>Assigned tasks</h3></div><Link href={href('my-tasks')}>View all</Link></div>
      {tasks.error ? <p role="status">Task data is temporarily unavailable.</p> : taskRows?.length ? <ul>
        {taskRows.map((task) => <li key={task.id}><span className="workspace-bento-dot" aria-hidden="true" /><div><strong>{task.title}</strong><span>{task.status === 'in_progress' ? 'In progress' : 'Open'}{task.due_at ? ` · Due ${new Date(task.due_at).toLocaleDateString()}` : ''}</span></div></li>)}
      </ul> : <p>No assigned tasks are currently open.</p>}
    </article>

    <article className="workspace-bento-card workspace-bento-list">
      <div className="workspace-bento-heading"><div><p className="workspace-bento-eyebrow">RECORDED ACTIVITY</p><h3>Recent workflow runs</h3></div><Link href="/#requests">Request Centre</Link></div>
      {runs.error ? <p role="status">Run history is temporarily unavailable.</p> : runRows?.length ? <ul>
        {runRows.map((run) => {
          const request = Array.isArray(run.request) ? run.request[0] : run.request;
          return <li key={run.id}><span className={`workspace-bento-dot is-${run.status}`} aria-hidden="true" /><div><strong>{request?.title ?? 'Operational request'}</strong><span>{run.status.replaceAll('_', ' ')} · <time dateTime={run.created_at}>{new Date(run.created_at).toLocaleString()}</time></span></div></li>;
        })}
      </ul> : <p>No workflow runs are recorded for this workspace yet.</p>}
    </article>
  </section>;
}
