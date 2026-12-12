'use client';

import { useEffect, useState } from 'react';
import { currentUser } from '@/lib/workspace-data';

const steps = [
  {
    icon: 'waving_hand',
    title: 'Welcome to NEXOpsFlow, ' + currentUser.name.split(' ')[0],
    points: [
      'From request to execution: tell NEXOpsFlow what you need and it coordinates the work.',
      'You provide information, make decisions and give approvals. You do not need to chase teams or remember every step.',
    ],
  },
  {
    icon: 'add_task',
    title: 'Start with a request',
    points: [
      'Describe what you need. NEXOpsFlow plans the workflow, runs the permitted actions and tracks every step.',
      'Results are checked before they reach you, so you only review what is ready.',
    ],
  },
  {
    icon: 'workspaces',
    title: 'Your workspace',
    points: [
      'My Workspace holds everything for your role in four areas: Overview, My Tasks, Tools and Deliverables.',
      'Each tool is explained before you use it, so you always know what will happen.',
    ],
  },
  {
    icon: 'verified',
    title: 'You decide and approve',
    points: [
      'Each task page shows the next action in plain language, with a progress bar.',
      'Press Ctrl + K any time to jump anywhere. Look for the help links on each page if you get stuck.',
    ],
  },
];

export function Onboarding({ open, onClose, onFinish }: { open: boolean; onClose: () => void; onFinish: () => void }) {
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const last = index === steps.length - 1;

  useEffect(() => {
    if (open) setIndex(0);
  }, [open]);

  return (
    <md-dialog open={open} onclosed={onClose} aria-label="Guided tour">
      <md-icon slot="icon">{step.icon}</md-icon>
      <div slot="headline">{step.title}</div>
      <div slot="content" className="tour-content">
        <ul className="tour-points md-typescale-body-large">
          {step.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <div className="tour-progress">
          <md-linear-progress value={(index + 1) / steps.length} aria-label={'Tour progress, step ' + (index + 1) + ' of ' + steps.length} />
          <span className="md-typescale-label-medium">Step {index + 1} of {steps.length}</span>
        </div>
      </div>
      <div slot="actions">
        {!last && <md-text-button onclick={() => onClose()}>Skip tour</md-text-button>}
        {index > 0 && <md-text-button onclick={() => setIndex(index - 1)}>Back</md-text-button>}
        {last ? (
          <md-filled-button onclick={onFinish}>Start working</md-filled-button>
        ) : (
          <md-filled-tonal-button onclick={() => setIndex(index + 1)}>Next</md-filled-tonal-button>
        )}
      </div>
    </md-dialog>
  );
}
