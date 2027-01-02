'use client';

import { useEffect, useMemo, useState } from 'react';
import { navigate } from '@/components/studio/lib/route';
import { dateLabel, isOverdue, useStore } from '@/components/studio/lib/store';
import { brand, sampleActivity, workspaces } from '@/components/studio/lib/workspace-data';
import { TaskList } from '../task-list';
import { EmptyState, ExecutionFlow, SectionTitle, WorkflowProgress } from '../ui';
import type { Operations } from '@/app/operations-contract';

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

export function OverviewView({ onTour }: { onTour: () => void }) {
  const { tasks, progress, updateProgress, canReview, connected } = useStore();
  const [operations, setOperations] = useState<Operations>();
  const [operationsError, setOperationsError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string>();
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!connected) return;
    let active = true;
    const refresh = async () => {
      if (active) setRefreshing(true);
      try {
        const response = await fetch('/api/v1/operations', { cache: 'no-store' });
        const result = await response.json();
        if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Operational data is unavailable.');
        if (active) {
          setOperations(result as Operations);
          setOperationsError('');
          setUpdatedAt(new Date().toISOString());
        }
      } catch (error) {
        if (active) setOperationsError(error instanceof Error ? error.message : 'Operational data is unavailable.');
      } finally {
        if (active) setRefreshing(false);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [connected, refreshKey]);

  const activity = connected ? [
    ...tasks.flatMap(task => (task.history ?? []).map(entry => ({
      title: task.title, when: entry.at ?? '', status: entry.label, id: task.id,
    }))),
    ...(operations?.requests.flatMap(item => item.events.map(event => ({
      title: item.title, when: event.at, status: event.type.replace('workflow.', '').replace('request.', ''), id: item.id,
    }))) ?? []),
  ].filter(item => Number.isFinite(Date.parse(item.when)))
    .sort((left, right) => Date.parse(right.when) - Date.parse(left.when)).slice(0, 6) : [];

  const { next, awaiting, active, overdue, deadlines, pending, approved } = useMemo(() => {
    const open = tasks.filter(task => task.mine !== false && (task.status === 'To do' || task.status === 'In progress'));
    const sorted = [...open].sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || (a.due || '9999').localeCompare(b.due || '9999'));
    return {
      next: sorted[0],
      pending: open.length,
      deadlines: sorted.filter(task => task.due).slice(0, 4),
      approved: tasks.filter(task => task.status === 'Approved'),
      awaiting: tasks.filter(task => task.status === 'In review' && (canReview ? !task.mine : task.mine !== false)),
      active: open.filter(task => task.status === 'In progress'),
      overdue: open.filter(isOverdue),
    };
  }, [tasks, canReview]);

  const submitted = tasks.some((task) => task.submitted);
  const checklist = [
    { label: 'Take the guided tour', done: progress.tourDone, action: onTour, actionLabel: 'Start tour' },
    { label: 'Open your workspace', done: progress.openedWorkspace, action: () => navigate('workspace'), actionLabel: 'Open' },
    { label: 'Submit a deliverable for review', done: submitted, action: () => navigate('tasks'), actionLabel: 'See tasks' },
  ];
  const showChecklist = !progress.checklistDismissed && checklist.some((item) => !item.done) && progress.visits < 4;
  const isNew = progress.visits < 3;

  return (
    <div className="stack overview-grid">
      <section className="hero" aria-labelledby="page-title">
        <div className="hero-copy">
          <p className="md-typescale-label-large hero-eyebrow">{brand.tagline}</p>
          <h1 id="page-title" className="md-typescale-display-small">
            {greeting()}
          </h1>
          <p className="md-typescale-body-large">
            {pending ? `You have ${pending} open task${pending === 1 ? '' : 's'}.` : 'No open tasks assigned to you.'}
            {canReview && awaiting.length > 0 && ` ${awaiting.length} awaiting your decision.`}
          </p>
          <div className="button-row">
            <md-filled-button onclick={() => navigate('requests')}>
              <md-icon slot="icon">add_task</md-icon>
              Start a request
            </md-filled-button>
            <md-outlined-button onclick={() => navigate('tasks/new')}>Create a task</md-outlined-button>
          </div>
        </div>
      </section>

      {showChecklist && (
        <section className="card" aria-labelledby="getting-started">
          <SectionTitle
            action={
              <md-text-button onclick={() => updateProgress({ checklistDismissed: true })}>Dismiss</md-text-button>
            }
          >
            <span id="getting-started">Getting started</span>
          </SectionTitle>
          <ul className="checklist">
            {checklist.map((item) => (
              <li key={item.label} className={item.done ? 'is-done' : undefined}>
                <md-icon aria-hidden="true">{item.done ? 'check_circle' : 'radio_button_unchecked'}</md-icon>
                <span className="md-typescale-body-large">
                  {item.label}
                  <span className="sr-only">{item.done ? ' (done)' : ' (not done yet)'}</span>
                </span>
                {!item.done && <md-text-button onclick={item.action}>{item.actionLabel}</md-text-button>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card command-pipeline" aria-labelledby="pipeline-heading" data-bento="pipeline">
        <SectionTitle action={<md-text-button onclick={() => navigate('requests')}>Open Request Centre</md-text-button>}>
          <span id="pipeline-heading">Live execution pipeline</span>
        </SectionTitle>
        <p className="md-typescale-body-small muted">
          {operations?.source === 'local_execution' ? 'Local development runs · refreshes every 15 seconds' : 'Organization request records · refreshes every 15 seconds'}
          {operations && ` · latest ${operations.requests.length} records`}
        </p>
        <div className="pipeline-data-region" aria-busy={!operations && !operationsError}>
          {operationsError && <div role="alert" className="pipeline-error"><span>{operationsError}</span>
            <md-text-button onclick={() => setRefreshKey(value => value + 1)}>Retry</md-text-button></div>}
          {!operations && !operationsError && <div className="pipeline-loading" role="status" aria-label="Loading recorded runs">
            <span className="sr-only">Loading recorded runs…</span>
            <div className="pipeline-statuses" aria-hidden="true">
              {['queued', 'running', 'completed', 'failed'].map(status => <div className="pipeline-status pipeline-status-placeholder" key={status}>
                <span className="pipeline-placeholder-number" /><span className="pipeline-placeholder-label" />
              </div>)}
            </div>
            <div className="pipeline-loading-runs" aria-hidden="true">
              {Array.from({ length: 3 }, (_, index) => <div className="pipeline-loading-row" key={index} />)}
            </div>
            <p className="pipeline-updated pipeline-placeholder-updated" aria-hidden="true"><span /></p>
          </div>}
          {operations && <>
            <div className="pipeline-statuses" aria-label="Request run status counts">
              {([
                ['queued', 'Queued', 'hourglass_empty'], ['running', 'Running', 'autorenew'],
                ['succeeded', 'Completed', 'task_alt'], ['failed', 'Failed', 'error'],
              ] as const).map(([status, label, icon]) => {
                const count = operations.requests.filter(item => item.run.status === status).length;
                return <div className={'pipeline-status status-' + status} key={status}>
                  <md-icon aria-hidden="true">{icon}</md-icon><strong>{count}</strong><span>{label}</span>
                </div>;
              })}
            </div>
            {operations.requests.length ? <ul className="pipeline-runs" aria-label="Latest workflow runs">
              {operations.requests.slice(0, 3).map(item => <li key={item.id}>
                <span className={'run-indicator run-' + item.run.status} aria-hidden="true" />
                <span><strong>{item.title}</strong><small>{item.run.steps.length} recorded steps · {new Date(item.createdAt).toLocaleString()}</small></span>
                <span className="md-typescale-label-medium">{item.run.status}</span>
              </li>)}
            </ul> : <EmptyState icon="account_tree" title="No recorded runs yet">Submit a request to see its real queue and execution state here.</EmptyState>}
            <p className="pipeline-updated md-typescale-body-small muted" aria-live="polite">
              {refreshing ? 'Refreshing…' : updatedAt ? 'Updated ' + new Date(updatedAt).toLocaleTimeString() : 'Waiting for data'}
            </p>
          </>}
        </div>
        <div className="pipeline-action">
          <div><strong>What should NEXOpsFlow handle?</strong><p className="md-typescale-body-small muted">Continue in the existing authenticated request flow.</p></div>
          <md-filled-tonal-button onclick={() => navigate('requests')}><md-icon slot="icon">add_task</md-icon>Start a request</md-filled-tonal-button>
        </div>
      </section>

      <section aria-label="Attention summary from loaded workspace tasks" className="stat-grid" data-bento="metrics">
        <a className="stat-card" href="#tasks">
          <md-ripple />
          <md-icon aria-hidden="true">autorenew</md-icon>
          <span className="md-typescale-display-small">{active.length}</span>
          <span className="md-typescale-label-large">Your work in progress</span>
        </a>
        <a className="stat-card" href="#deliverables">
          <md-ripple />
          <md-icon aria-hidden="true">hourglass_top</md-icon>
          <span className="md-typescale-display-small">{awaiting.length}</span>
          <span className="md-typescale-label-large">{canReview ? 'Ready for your review' : 'Awaiting approval'}</span>
        </a>
        <a className={'stat-card' + (overdue.length ? ' is-alert' : '')} href="#tasks">
          <md-ripple />
          <md-icon aria-hidden="true">schedule</md-icon>
          <span className="md-typescale-display-small">{overdue.length}</span>
          <span className="md-typescale-label-large">Overdue</span>
        </a>
      </section>

      <div className="two-col">
        <section className="card" aria-labelledby="next-step">
          <SectionTitle><span id="next-step">Your next step</span></SectionTitle>
          {next ? (
            <div className="next-step">
              <div>
                <p className="md-typescale-label-large next-meta">
                  {workspaces[next.workspace]?.name} · {next.due ? 'Due ' + dateLabel(next.due, true) : 'No due date'}
                </p>
                <h3 className="md-typescale-headline-small">{next.title}</h3>
                {next.description && <p className="md-typescale-body-medium clamp">{next.description}</p>}
              </div>
              <WorkflowProgress task={next} />
              <div className="button-row">
                <md-filled-tonal-button onclick={() => navigate('task/' + next.id)}>
                  {next.status === 'To do' ? 'Start this task' : 'Continue'}
                  <md-icon slot="icon">arrow_forward</md-icon>
                </md-filled-tonal-button>
              </div>
            </div>
          ) : (
            <EmptyState icon="celebration" title="You are all caught up">
              Nothing needs your attention. Start a request and NEXOpsFlow will coordinate the work.
            </EmptyState>
          )}
        </section>

        <section className="card" aria-labelledby="decisions">
          <SectionTitle
            action={awaiting.length > 0 ? <md-text-button onclick={() => navigate('deliverables')}>View all</md-text-button> : undefined}
          >
            <span id="decisions">{canReview ? 'Needs your decision' : 'Waiting for review'}</span>
          </SectionTitle>
          {awaiting.length ? (
            <TaskList tasks={awaiting.slice(0, 3)} label="Deliverables awaiting approval" />
          ) : (
            <EmptyState icon="verified" title="No approvals waiting">
              When a deliverable is submitted, it appears here with a clear approve or request-changes choice.
            </EmptyState>
          )}
        </section>
      </div>

      <section className="card" aria-labelledby="due-next">
        <SectionTitle><span id="due-next">Your deadlines</span></SectionTitle>
        {deadlines.length ? <TaskList tasks={deadlines} label="Open tasks by due date" /> :
          <p>No deadlines yet. Add a due date when creating a task to see it here.</p>}
      </section>
      <section className="card" aria-labelledby="approved-work">
        <SectionTitle action={<md-text-button onclick={() => navigate('deliverables')}>View all</md-text-button>}>
          <span id="approved-work">Approved work</span>
        </SectionTitle>
        <p>{approved.length} of {tasks.length} loaded tasks approved</p>
        <progress className="completion" aria-label="Approved tasks" max={tasks.length || 1} value={approved.length} />
        {approved.length > 0 && <TaskList tasks={approved.sort((left, right) => (right.completed ?? '').localeCompare(left.completed ?? '')).slice(0, 2)} label="Latest approved work" />}
      </section>
      <section className="card" aria-labelledby="how-it-works">
        <details open={isNew} className="disclosure">
          <summary className="md-typescale-title-large" id="how-it-works">
            From request to execution
            <md-icon aria-hidden="true">expand_more</md-icon>
          </summary>
          <p className="md-typescale-body-medium disclosure-lead">{brand.description} You provide information and decisions. NEXOpsFlow does the coordinating.</p>
          <ExecutionFlow />
        </details>
      </section>

      <section className="card" aria-labelledby="recent-activity">
        <SectionTitle><span id="recent-activity">Recent activity</span></SectionTitle>
        {!connected && <p className="md-typescale-body-small muted">Sample activity</p>}
        {connected && !activity.length && <p>No recorded task activity to show.</p>}
        <ul className="activity">
          {activity.map(item => (
            <li key={item.id + item.when + item.status}>
              <md-icon aria-hidden="true">history</md-icon>
              <a href={'#task/' + item.id}>{item.title}
                <time className="md-typescale-body-small muted block" dateTime={item.when}>{new Date(item.when).toUTCString()}</time>
              </a>
              <span className="md-typescale-label-medium activity-status">{item.status}</span>
            </li>
          ))}
          {!connected && sampleActivity.map((item) => (
            <li key={item.title}>
              <md-icon aria-hidden="true">history</md-icon>
              <span>
                <span className="md-typescale-body-large">{item.title}</span>
                <span className="md-typescale-body-small muted block">
                  By {item.who} · {item.when}
                </span>
              </span>
              <span className="md-typescale-label-medium activity-status">{item.status}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
