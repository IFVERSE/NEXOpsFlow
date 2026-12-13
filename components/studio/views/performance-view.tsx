'use client';

import { useMemo, useState } from 'react';
import { useStore } from '@/components/studio/lib/store';
import { workspaces } from '@/components/studio/lib/workspace-data';
import { EmptyState, PageHeader, SectionTitle } from '../ui';

const day = 86400000;

export function PerformanceView() {
  const { tasks } = useStore();
  const [period, setPeriod] = useState(30);

  const stats = useMemo(() => {
    const now = new Date();
    const end = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const start = end - day * period;
    const completed = tasks.filter((task) => task.completed && Date.parse(task.completed) >= start && Date.parse(task.completed) < end);
    const dated = completed.filter((task) => task.due);
    const onTime = dated.filter((task) => task.completed!.slice(0, 10) <= task.due).length;
    const reviewed = completed.filter((task) => task.submitted);
    const average = reviewed.length ? reviewed.reduce((total, task) => total + (Date.parse(task.completed!) - Date.parse(task.submitted!)) / day, 0) / reviewed.length : null;
    const counts = Array.from({ length: period }, (_, index) => completed.filter((task) => Date.parse(task.completed!) < start + day * (index + 1)).length);
    const points = counts.map((count, index) => (index / Math.max(1, period - 1)) * 400 + ',' + (126 - (count / Math.max(1, completed.length)) * 110)).join(' ');
    return { completed, dated, onTime, average, points };
  }, [tasks, period]);

  const { completed, dated, onTime, average, points } = stats;

  return (
    <div className="stack">
      <PageHeader
        title="Performance"
        subtitle="How work is moving from request to approved outcome."
        helpLabel="Where do these numbers come from?"
        help={<p>These figures are calculated from the tasks in your active organization. Search and analytics connections will add traffic data once an administrator connects them.</p>}
        actions={
          <md-outlined-select label="Period" value={String(period)} onchange={(event: Event) => setPeriod(Number((event.target as HTMLSelectElement).value))}>
            {[7, 30, 90].map((value) => (
              <md-select-option key={value} value={String(value)} selected={value === period}>
                <div slot="headline">Last {value} days</div>
              </md-select-option>
            ))}
          </md-outlined-select>
        }
      />

      <section className="stat-grid" aria-label="Key figures">
        <div className="stat-card static"><md-icon aria-hidden="true">task_alt</md-icon><span className="md-typescale-display-small">{completed.length}</span><span className="md-typescale-label-large">Outcomes approved</span></div>
        <div className="stat-card static"><md-icon aria-hidden="true">timer</md-icon><span className="md-typescale-display-small">{average === null ? '—' : average.toFixed(1) + 'd'}</span><span className="md-typescale-label-large">Average time to approve</span></div>
        <div className="stat-card static"><md-icon aria-hidden="true">event_available</md-icon><span className="md-typescale-display-small">{dated.length ? Math.round((onTime / dated.length) * 100) + '%' : '—'}</span><span className="md-typescale-label-large">Delivered on time</span></div>
      </section>

      {completed.length === 0 ? (
        <EmptyState icon="monitoring" title="No approved outcomes in this period">
          Approve a deliverable, or choose a longer period, and the trend appears here.
        </EmptyState>
      ) : (
        <div className="two-col">
          <section className="card" aria-labelledby="trend-h">
            <SectionTitle><span id="trend-h">Approved over time</span></SectionTitle>
            <svg className="trend" viewBox="0 0 400 138" preserveAspectRatio="none" role="img" aria-label={completed.length + ' cumulative approvals over ' + period + ' days'}>
              <polygon className="trend-area" points={'0,138 ' + points + ' 400,138'} />
              <polyline className="trend-line" points={points} fill="none" vectorEffect="non-scaling-stroke" />
            </svg>
          </section>
          <section className="card" aria-labelledby="by-ws">
            <SectionTitle><span id="by-ws">By workspace</span></SectionTitle>
            <ul className="bars">
              {workspaces.map((item, index) => {
                const count = completed.filter((task) => task.workspace === index).length;
                return (
                  <li key={item.key}>
                    <span className="md-typescale-body-medium">{item.short}</span>
                    <md-linear-progress value={count / Math.max(1, completed.length)} aria-label={item.short + ' share of approvals'} />
                    <span className="md-typescale-label-large">{count}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}

      <section className="card" aria-labelledby="sources-h">
        <details className="disclosure">
          <summary className="md-typescale-title-large" id="sources-h">
            Analytics connections
            <md-icon aria-hidden="true">expand_more</md-icon>
          </summary>
          <ul className="activity">
            {[['search', 'Google Search Console'], ['monitoring', 'Google Analytics 4']].map(([icon, name]) => (
              <li key={name}>
                <md-icon aria-hidden="true">{icon}</md-icon>
                <span><span className="md-typescale-body-large">{name}</span><span className="md-typescale-body-small muted block">Connection planned. Administrators will set this up in Settings.</span></span>
                <span className="md-typescale-label-medium activity-status">Not connected</span>
              </li>
            ))}
          </ul>
        </details>
      </section>
    </div>
  );
}
