'use client';

import { useState } from 'react';
import { navigate } from '@/components/studio/lib/route';
import { useStore } from '@/components/studio/lib/store';
import { TaskList } from '../task-list';
import { EmptyState, PageHeader } from '../ui';

export function DeliverablesView({reviews}:{reviews?:boolean}) {
  const { tasks, canReview } = useStore();
  const [tab, setTab] = useState(0);

  const groups = [
    {
      label: 'Awaiting approval',
      tasks: tasks.filter((task) => task.status === 'In review'),
      empty: { icon: 'verified', title: 'Nothing is waiting for approval', text: 'When a deliverable is submitted it appears here, and the reviewer can approve it or request changes.' },
    },
    {
      label: 'Approved',
      tasks: tasks.filter((task) => task.status === 'Approved'),
      empty: { icon: 'inventory_2', title: 'No approved deliverables yet', text: 'Approved outcomes are recorded here with their full history.' },
    },
    {
      label: 'Drafts',
      tasks: tasks.filter((task) => (task.status === 'To do' || task.status === 'In progress') && task.draft?.trim()),
      empty: { icon: 'edit_note', title: 'No drafts in progress', text: 'Drafts you save on a task appear here until you submit them.' },
    },
  ];
  const current = groups[tab];

  return (
    <div className="stack">
      <PageHeader
        title="Deliverables"
        subtitle="Outcomes that have been submitted, verified and approved."
        helpLabel="What is a deliverable?"
        help={<p>A deliverable is the result of a task. It starts as a draft, is submitted for review, and becomes an approved outcome once a reviewer signs it off.{canReview ? ' You can approve submissions from the task page.' : ''}</p>}
      />
      {reviews && <section className="stack">
        <h2 className="md-typescale-title-large">Examtice review</h2>
        <p>Compare staged files with live checks or review a workflow before deciding its next step.</p>
        <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
          <md-filled-button href="/seo-review">Review files</md-filled-button>
          <md-outlined-button href="/seo-review?view=report">Release report</md-outlined-button>
          <md-outlined-button href="/seo-review?view=agents">Agent workflows</md-outlined-button>
        </div>
      </section>}
      <md-tabs active-tab-index={tab} onchange={(event: Event) => setTab((event.target as HTMLElement & { activeTabIndex: number }).activeTabIndex)} aria-label="Deliverable status">
        {groups.map((group) => (
          <md-primary-tab key={group.label}>
            {group.label} ({group.tasks.length})
          </md-primary-tab>
        ))}
      </md-tabs>
      <div role="tabpanel" aria-label={current.label}>
        {current.tasks.length ? (
          <TaskList tasks={current.tasks} label={current.label} />
        ) : (
          <EmptyState icon={current.empty.icon} title={current.empty.title} action={<md-filled-tonal-button onclick={() => navigate('tasks')}>Go to tasks</md-filled-tonal-button>}>
            {current.empty.text}
          </EmptyState>
        )}
      </div>
    </div>
  );
}
