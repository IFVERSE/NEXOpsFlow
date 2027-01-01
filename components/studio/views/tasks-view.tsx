'use client';

import { lazy, Suspense, useState } from 'react';
import { navigate } from '@/components/studio/lib/route';
import { useStore } from '@/components/studio/lib/store';
import { statusLabels, statuses, workspaces } from '@/components/studio/lib/workspace-data';
import type { Status } from '@/components/studio/lib/workspace-data';
import { EmptyState, PageHeader } from '../ui';

const NewTaskDialog = lazy(() => import('../new-task-dialog').then((module) => ({ default: module.NewTaskDialog })));
const TaskList = lazy(() => import('../task-list').then((module) => ({ default: module.TaskList })));
const RequestCentre = lazy(() => import('./request-centre').then((module) => ({ default: module.RequestCentre })));
const RequestCentreLoading = () => (
  <div className="request-centre request-centre-loading" role="status" aria-label="Loading Request Centre">
    <p className="sr-only">Loading Request Centre…</p>
    <section className="card form-stack request-loading-form" aria-hidden="true">
      <div className="request-loading-block request-loading-heading" />
      <div className="request-loading-block request-loading-copy" />
      <div className="request-loading-block request-loading-field" />
      <div className="request-loading-block request-loading-field" />
      <div className="request-loading-block request-loading-field" />
      <div className="request-loading-block request-loading-button" />
    </section>
    <section className="card request-loading-history" aria-hidden="true">
      <div className="request-loading-block request-loading-heading" />
      <div className="request-loading-block request-loading-copy" />
    </section>
  </div>
);

export function TasksView({ tab, create }: { tab: 'tasks' | 'requests'; create?: boolean }) {
  const { tasks, assignedWorkspace } = useStore();
  const [filter, setFilter] = useState<Status | 'All'>('All');
  const [creating, setCreating] = useState(!!create);
  const defaultWorkspace = workspaces.findIndex((item) => item.key === assignedWorkspace.key);
  const shown = tasks.filter((task) => filter === 'All' || task.status === filter);

  return (
    <div className="stack">
      <PageHeader
        title="Tasks & Workflow"
        subtitle="Requests and tasks move from request to approved outcome. The next action is always shown."
        helpLabel="Requests, tasks and workflow: what is the difference?"
        help={
          <>
            <p><strong>Requests</strong> are things you ask NEXOpsFlow to get done. The system runs the steps and reports the result.</p>
            <p><strong>Tasks</strong> are pieces of work that people complete and submit for approval. Each one follows seven workflow stages.</p>
          </>
        }
        actions={
          tab === 'tasks' ? (
            <md-filled-button onclick={() => setCreating(true)}>
              <md-icon slot="icon">add</md-icon>
              New task
            </md-filled-button>
          ) : undefined
        }
      />

      <div className="request-tabs" role="tablist" aria-label="Tasks and requests">
        <button type="button" role="tab" aria-selected={tab === 'tasks'} onClick={() => navigate('tasks')}>Tasks</button>
        <button type="button" role="tab" aria-selected={tab === 'requests'} onClick={() => navigate('requests')}>Requests</button>
      </div>

      {tab === 'requests' ? (
        <Suspense fallback={<RequestCentreLoading />}><RequestCentre /></Suspense>
      ) : (
        <div className="stack" role="tabpanel" aria-label="Tasks">
          <md-chip-set aria-label="Filter tasks by status">
            {(['All', ...statuses] as const).map((status) => (
              <md-filter-chip
                key={status}
                label={status === 'All' ? 'All' : statusLabels[status]}
                selected={filter === status}
                onclick={(event: Event) => {
                  (event.currentTarget as HTMLElement & { selected: boolean }).selected = true;
                  setFilter(status);
                }}
              />
            ))}
          </md-chip-set>

          {shown.length === 0 ? (
            <EmptyState
              icon="task_alt"
              title={filter === 'All' ? 'No tasks yet' : 'No tasks with this status'}
              action={filter === 'All' ? <md-filled-tonal-button onclick={() => setCreating(true)}>Create your first task</md-filled-tonal-button> : <md-text-button onclick={() => setFilter('All')}>Show all tasks</md-text-button>}
            >
              {filter === 'All' ? 'Create a task or start a request. Each one is pre-filled so it only takes a moment.' : 'Choose another status, or show everything.'}
            </EmptyState>
          ) : (
            statuses
              .filter((status) => shown.some((task) => task.status === status))
              .map((status) => {
                const group = shown.filter((task) => task.status === status);
                return (
                  <section key={status} className="stack-sm" aria-labelledby={'group-' + status.replace(' ', '-')}>
                    <h2 id={'group-' + status.replace(' ', '-')} className="md-typescale-title-medium group-title">
                      {statusLabels[status]} <span className="muted">· {group.length}</span>
                    </h2>
                    <Suspense fallback={<div className="loading" role="status">Loading tasks…</div>}>
                      <TaskList tasks={group} label={statusLabels[status] + ' tasks'} />
                    </Suspense>
                  </section>
                );
              })
          )}
        </div>
      )}

      {tab === 'tasks' && creating && <Suspense fallback={null}><NewTaskDialog open onClose={() => setCreating(false)} defaultWorkspace={defaultWorkspace} /></Suspense>}
    </div>
  );
}
