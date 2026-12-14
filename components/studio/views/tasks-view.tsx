'use client';

import { useState } from 'react';
import { navigate } from '@/components/studio/lib/route';
import { useStore } from '@/components/studio/lib/store';
import { statusLabels, statuses, workspaces } from '@/components/studio/lib/workspace-data';
import type { Status } from '@/components/studio/lib/workspace-data';
import { NewTaskDialog } from '../new-task-dialog';
import { TaskList } from '../task-list';
import { EmptyState, PageHeader } from '../ui';
import { RequestCentre } from './request-centre';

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

      <md-tabs active-tab-index={tab === 'tasks' ? 0 : 1} onchange={(event: Event) => navigate((event.target as HTMLElement & { activeTabIndex: number }).activeTabIndex === 0 ? 'tasks' : 'requests')} aria-label="Tasks and requests">
        <md-primary-tab>Tasks</md-primary-tab>
        <md-primary-tab>Requests</md-primary-tab>
      </md-tabs>

      {tab === 'requests' ? (
        <RequestCentre />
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
                    <TaskList tasks={group} label={statusLabels[status] + ' tasks'} />
                  </section>
                );
              })
          )}
        </div>
      )}

      <NewTaskDialog open={creating} onClose={() => setCreating(false)} defaultWorkspace={defaultWorkspace} />
    </div>
  );
}
