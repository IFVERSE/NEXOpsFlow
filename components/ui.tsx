import type { ReactNode } from 'react';
import { lifecycle, stages, statusLabels } from '@/lib/workspace-data';
import type { Status } from '@/lib/workspace-data';
import { stageFor } from '@/lib/store';
import type { Task } from '@/lib/store';

export function InlineHelp({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="inline-help">
      <summary className="md-typescale-label-large">
        <md-icon aria-hidden="true">help</md-icon>
        {label}
      </summary>
      <div className="md-typescale-body-medium">{children}</div>
    </details>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  help,
  helpLabel = 'What is this page for?',
}: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
  help?: ReactNode;
  helpLabel?: string;
}) {
  return (
    <>
      <header className="page-header">
        <div>
          <h1 id="page-title" className="md-typescale-headline-medium">{title}</h1>
          <p className="md-typescale-body-large page-subtitle">{subtitle}</p>
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {help && <InlineHelp label={helpLabel}>{help}</InlineHelp>}
    </>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="section-title">
      <h2 className="md-typescale-title-large">{children}</h2>
      {action}
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon: string; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <span className="empty-icon" aria-hidden="true"><md-icon>{icon}</md-icon></span>
      <h3 className="md-typescale-title-medium">{title}</h3>
      <p className="md-typescale-body-medium">{children}</p>
      {action}
    </div>
  );
}

const statusIcons: Record<Status, string> = {
  'To do': 'radio_button_unchecked',
  'In progress': 'autorenew',
  'In review': 'hourglass_top',
  Approved: 'check_circle',
};

export function StatusBadge({ status, overdue = false }: { status: Status; overdue?: boolean }) {
  return (
    <span className={'status-badge status-' + status.toLowerCase().replace(' ', '-') + (overdue ? ' status-overdue' : '')}>
      <md-icon aria-hidden="true">{overdue ? 'schedule' : statusIcons[status]}</md-icon>
      <span className="md-typescale-label-medium">{overdue ? 'Overdue' : statusLabels[status]}</span>
    </span>
  );
}

export function Banner({ tone = 'info', icon, children }: { tone?: 'info' | 'error' | 'success'; icon?: string; children: ReactNode }) {
  const defaultIcon = tone === 'error' ? 'error' : tone === 'success' ? 'check_circle' : 'info';
  return (
    <div className={'banner banner-' + tone} role={tone === 'error' ? 'alert' : 'status'}>
      <md-icon aria-hidden="true">{icon ?? defaultIcon}</md-icon>
      <div className="md-typescale-body-medium">{children}</div>
    </div>
  );
}

/** The request-to-execution spine: what the person does and what NEXOpsFlow coordinates. */
export function ExecutionFlow() {
  return (
    <ol className="exec-flow" aria-label="From request to execution">
      {lifecycle.map((phase, index) => (
        <li key={phase.key} className={'exec-phase' + (phase.actor === 'You' ? ' is-you' : '')}>
          <span className="exec-icon" aria-hidden="true"><md-icon>{phase.icon}</md-icon></span>
          <span className="md-typescale-title-small">{index + 1}. {phase.label}</span>
          <span className="md-typescale-label-small exec-actor">{phase.actor === 'You' ? 'You' : 'NEXOpsFlow does this'}</span>
          <span className="md-typescale-body-small exec-text">{phase.text}</span>
        </li>
      ))}
    </ol>
  );
}

export function WorkflowProgress({ task, detailed = false }: { task: Task; detailed?: boolean }) {
  const step = stageFor(task);
  const complete = step >= stages.length;
  const notStarted = task.status === 'To do';
  const label = complete
    ? 'Workflow complete'
    : notStarted
      ? 'Not started · First stage: ' + stages[0]
      : 'Step ' + (step + 1) + ' of ' + stages.length + ' · ' + stages[Math.min(step, stages.length - 1)];
  const value = complete ? 1 : notStarted ? 0 : (step + 1) / stages.length;
  return (
    <div className="workflow">
      <p className="md-typescale-label-large workflow-label">{label}</p>
      <md-linear-progress value={value} aria-label={label} />
      {detailed && (
        <ol className="stage-list">
          {stages.map((stage, index) => {
            const state = index < step ? 'done' : index === step && !notStarted ? 'current' : 'upcoming';
            return (
              <li key={stage} className={'stage stage-' + state} aria-current={state === 'current' ? 'step' : undefined}>
                <md-icon aria-hidden="true">{state === 'done' ? 'check_circle' : state === 'current' ? 'radio_button_checked' : 'radio_button_unchecked'}</md-icon>
                <span className="md-typescale-body-medium">{stage}</span>
                <span className="sr-only">{state === 'done' ? ', complete' : state === 'current' ? ', in progress' : ', upcoming'}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
