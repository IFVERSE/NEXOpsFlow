'use client';

import { useEffect, useMemo, useState } from 'react';
import { navigate } from '@/components/studio/lib/route';
import { isOverdue, useStore } from '@/components/studio/lib/store';
import { workspaces } from '@/components/studio/lib/workspace-data';
import type { WorkspaceDefinition } from '@/components/studio/lib/workspace-data';
import { NewTaskDialog } from '../new-task-dialog';
import { TaskList } from '../task-list';
import { Banner, EmptyState, PageHeader, SectionTitle, WorkflowProgress } from '../ui';

const tabs = ['Overview', 'My Tasks', 'Tools', 'Deliverables'] as const;

export function WorkspaceView({ workspaceKey }: { workspaceKey?: string }) {
  const { tasks, accessibleWorkspaces, assignedWorkspace, updateProgress } = useStore();
  const [tab, setTab] = useState(0);
  const [creating, setCreating] = useState(false);

  const workspace: WorkspaceDefinition | undefined = workspaceKey ? accessibleWorkspaces.find((item) => item.key === workspaceKey) : assignedWorkspace;
  const index = workspace ? workspaces.findIndex((item) => item.key === workspace.key) : -1;
  const mine = useMemo(() => tasks.filter((task) => task.workspace === index), [tasks, index]);

  useEffect(() => {
    updateProgress({ openedWorkspace: true });
  }, [updateProgress]);

  if (!workspace) {
    return (
      <div className="stack">
        <PageHeader title="My Workspace" subtitle="You do not have access to that workspace." />
        <EmptyState icon="lock" title="Workspace not available" action={<md-filled-tonal-button onclick={() => navigate('workspace')}>Go to my workspace</md-filled-tonal-button>}>
          Workspaces are shown according to your role. Ask an administrator if you need access.
        </EmptyState>
      </div>
    );
  }

  const open = mine.filter((task) => task.status !== 'Approved');
  const awaiting = mine.filter((task) => task.status === 'In review');
  const overdue = mine.filter(isOverdue);
  const focus = [...open].sort(
    (a, b) => Number(a.status === 'In review') - Number(b.status === 'In review') || (a.due || '9999').localeCompare(b.due || '9999'),
  )[0];
  const outputs = mine.filter((task) => task.status === 'In review' || task.status === 'Approved');

  return (
    <div className="stack">
      <PageHeader
        title={workspace.name}
        subtitle={workspace.summary}
        help={
          <>
            <p>A workspace holds everything for one function in four areas.</p>
            <ul>
              <li><strong>Overview</strong> shows what needs attention.</li>
              <li><strong>My Tasks</strong> lists what you are expected to complete.</li>
              <li><strong>Tools</strong> are the services NEXOpsFlow can run for you.</li>
              <li><strong>Deliverables</strong> are what has been submitted and approved.</li>
            </ul>
          </>
        }
        helpLabel="How does a workspace work?"
        actions={
          accessibleWorkspaces.length > 1 ? (
            <md-outlined-select label="Switch workspace" value={workspace.key} onchange={(event: Event) => navigate('workspace/' + (event.target as HTMLSelectElement).value)}>
              {accessibleWorkspaces.map((item) => (
                <md-select-option key={item.key} value={item.key} selected={item.key === workspace.key}>
                  <md-icon slot="start">{item.icon}</md-icon>
                  <div slot="headline">{item.name}</div>
                </md-select-option>
              ))}
            </md-outlined-select>
          ) : undefined
        }
      />

      <md-tabs active-tab-index={tab} onchange={(event: Event) => setTab((event.target as HTMLElement & { activeTabIndex: number }).activeTabIndex)} aria-label="Workspace areas">
        {tabs.map((name) => (
          <md-primary-tab key={name}>{name}</md-primary-tab>
        ))}
      </md-tabs>

      <div role="tabpanel" aria-label={tabs[tab]} className="stack">
        {tab === 0 && (
          <>
            {overdue.length > 0 && (
              <Banner tone="error" icon="schedule">
                {overdue.length === 1 ? '1 task is overdue.' : overdue.length + ' tasks are overdue.'} Open My Tasks to see which.
              </Banner>
            )}
            <div className="stat-grid">
              <div className="stat-card static"><md-icon aria-hidden="true">autorenew</md-icon><span className="md-typescale-display-small">{open.length}</span><span className="md-typescale-label-large">Open tasks</span></div>
              <div className="stat-card static"><md-icon aria-hidden="true">hourglass_top</md-icon><span className="md-typescale-display-small">{awaiting.length}</span><span className="md-typescale-label-large">Awaiting approval</span></div>
              <div className="stat-card static"><md-icon aria-hidden="true">check_circle</md-icon><span className="md-typescale-display-small">{mine.length - open.length}</span><span className="md-typescale-label-large">Approved</span></div>
            </div>
            <section className="card" aria-labelledby="ws-next">
              <SectionTitle><span id="ws-next">What to do next</span></SectionTitle>
              {focus ? (
                <div className="next-step">
                  <h3 className="md-typescale-headline-small">{focus.title}</h3>
                  <WorkflowProgress task={focus} />
                  <div className="button-row">
                    <md-filled-tonal-button onclick={() => navigate('task/' + focus.id)}>{focus.status === 'To do' ? 'Start this task' : 'Continue'}</md-filled-tonal-button>
                  </div>
                </div>
              ) : (
                <EmptyState icon="inbox" title="No tasks in this workspace yet" action={<md-filled-tonal-button onclick={() => setCreating(true)}>Create the first task</md-filled-tonal-button>}>
                  Create a task, or start a request and let NEXOpsFlow plan the work.
                </EmptyState>
              )}
            </section>
          </>
        )}

        {tab === 1 && (
          <section className="stack" aria-labelledby="ws-tasks">
            <SectionTitle action={<md-filled-button onclick={() => setCreating(true)}><md-icon slot="icon">add</md-icon>New task</md-filled-button>}>
              <span id="ws-tasks">My tasks</span>
            </SectionTitle>
            {mine.length ? (
              <TaskList tasks={mine} label={workspace.name + ' tasks'} />
            ) : (
              <EmptyState icon="task_alt" title="No tasks yet">
                Tasks assigned to this workspace appear here. You can create one now; the due date is pre-filled.
              </EmptyState>
            )}
          </section>
        )}

        {tab === 2 && (
          <section className="stack" aria-labelledby="ws-tools">
            <SectionTitle><span id="ws-tools">Tools for this workspace</span></SectionTitle>
            <p className="md-typescale-body-medium muted">
              You do not need to operate these tools yourself. Submit a request, and NEXOpsFlow runs the permitted steps, checks the result and asks you to approve it.
            </p>
            <ul className="tool-grid">
              {workspace.tools.map((tool) => (
                <li key={tool.id} className="card tool-card">
                  <span className="tool-icon" aria-hidden="true"><md-icon>{tool.icon}</md-icon></span>
                  <h3 className="md-typescale-title-medium">{tool.title}</h3>
                  <p className="md-typescale-body-medium">{tool.description}</p>
                  {tool.available ? (
                    <md-filled-tonal-button onclick={() => navigate((tool.href ?? '#requests').replace('#', ''))}>Start a request</md-filled-tonal-button>
                  ) : (
                    <>
                      <md-filled-tonal-button disabled>Not connected yet</md-filled-tonal-button>
                      <p className="md-typescale-label-small muted">Available once an administrator connects it.</p>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {tab === 3 && (
          <section className="stack" aria-labelledby="ws-deliverables">
            <SectionTitle><span id="ws-deliverables">Submitted and approved</span></SectionTitle>
            {outputs.length ? (
              <TaskList tasks={outputs} label={workspace.name + ' deliverables'} />
            ) : (
              <EmptyState icon="inventory_2" title="Nothing submitted yet">
                When you submit a deliverable for a task, it appears here while it waits for approval.
              </EmptyState>
            )}
          </section>
        )}
      </div>

      <NewTaskDialog open={creating} onClose={() => setCreating(false)} defaultWorkspace={index} />
    </div>
  );
}
