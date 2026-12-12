'use client';

import { useMemo } from 'react';
import { navigate } from '@/lib/route';
import { dateLabel, isOverdue, useStore } from '@/lib/store';
import { brand, currentUser, sampleActivity, workspaces } from '@/lib/workspace-data';
import { TaskList } from '../task-list';
import { EmptyState, ExecutionFlow, SectionTitle, WorkflowProgress } from '../ui';

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

export function OverviewView({ onTour }: { onTour: () => void }) {
  const { tasks, progress, updateProgress, canReview } = useStore();

  const { next, awaiting, active, overdue } = useMemo(() => {
    const open = tasks.filter((task) => task.status === 'To do' || task.status === 'In progress');
    const sorted = [...open].sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || (a.due || '9999').localeCompare(b.due || '9999'));
    return {
      next: sorted[0],
      awaiting: tasks.filter((task) => task.status === 'In review'),
      active: tasks.filter((task) => task.status === 'In progress'),
      overdue: tasks.filter(isOverdue),
    };
  }, [tasks]);

  const submitted = tasks.some((task) => task.submitted);
  const checklist = [
    { label: 'Take the guided tour', done: progress.tourDone, action: onTour, actionLabel: 'Start tour' },
    { label: 'Open your workspace', done: progress.openedWorkspace, action: () => navigate('workspace'), actionLabel: 'Open' },
    { label: 'Submit a deliverable for review', done: submitted, action: () => navigate('tasks'), actionLabel: 'See tasks' },
  ];
  const showChecklist = !progress.checklistDismissed && checklist.some((item) => !item.done) && progress.visits < 4;
  const isNew = progress.visits < 3;

  return (
    <div className="stack">
      <section className="hero" aria-labelledby="page-title">
        <div className="hero-copy">
          <p className="md-typescale-label-large hero-eyebrow">{brand.tagline}</p>
          <h1 id="page-title" className="md-typescale-display-small">
            {greeting()}, {currentUser.name.split(' ')[0]}
          </h1>
          <p className="md-typescale-body-large">What would you like NEXOpsFlow to get done today? Describe it, make the decisions that are yours, and we coordinate the rest.</p>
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

      <section aria-label="Attention summary" className="stat-grid">
        <a className="stat-card" href="#tasks">
          <md-ripple />
          <md-icon aria-hidden="true">autorenew</md-icon>
          <span className="md-typescale-display-small">{active.length}</span>
          <span className="md-typescale-label-large">In progress</span>
        </a>
        <a className="stat-card" href="#deliverables">
          <md-ripple />
          <md-icon aria-hidden="true">hourglass_top</md-icon>
          <span className="md-typescale-display-small">{awaiting.length}</span>
          <span className="md-typescale-label-large">Awaiting approval</span>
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
        <p className="md-typescale-body-small muted">Sample activity shown until a live workspace is connected.</p>
        <ul className="activity">
          {sampleActivity.map((item) => (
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
