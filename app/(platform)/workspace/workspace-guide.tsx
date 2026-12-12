'use client';

import { useEffect, useRef, useState } from 'react';

type GuideContext = {
  name: string;
  role: string;
  firstTask?: string;
  tasksHref: string;
  deliverablesHref: string;
};

export function WorkspaceGuide({ workspace }: { workspace?: GuideContext }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState(false);
  const [reviewed, setReviewed] = useState(false);

  useEffect(() => {
    try { setReviewed(localStorage.getItem('nexopsflow-workspace-guide') === 'seen'); } catch {}
  }, []);
  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open, step]);

  function start() {
    setStep(0);
    setOpen(true);
    dialog.current?.showModal();
  }

  function finish() {
    try { localStorage.setItem('nexopsflow-workspace-guide', 'seen'); } catch {}
    setReviewed(true);
    setOpen(false);
    trigger.current?.focus();
  }

  const steps = [
    { title: 'Confirm your assignment', content: workspace
      ? <p>You are assigned to {workspace.name} as {workspace.role}. If that looks incorrect, contact your organization administrator.</p>
      : <p>Open My Workspace to see your assignments and the role you hold in each one.</p> },
    { title: 'Find your way around', content: <p>Overview shows what needs attention. My Tasks lists your assignments. Tools opens the request workflow. Deliverables shows submitted work and feedback.</p> },
    { title: 'Choose your first task', content: <p>{workspace?.firstTask
      ? <>Start with <strong>{workspace.firstTask}</strong>, your highest-priority open task. </>
      : <>For example, read an inventory assignment and check its due date. </>}
      <a href={workspace?.tasksHref ?? '/workspace'} onClick={() => dialog.current?.close()}>Open your tasks</a>.
    </p> },
    { title: 'Submit work and check feedback', content: <p><a href={workspace?.deliverablesHref ?? '/workspace'} onClick={() => dialog.current?.close()}>Open Deliverables</a> to save a draft or submit your work. Review feedback appears beside the deliverable status.</p> },
    { title: 'Revisit the guide anytime', content: <p>Open Help or Knowledge Centre to replay the guide. You can return to your workspace at any time.</p> },
  ];
  const current = steps[step];

  return <div className="workspace-guide" id={workspace ? undefined : 'workspace-guide'}>
    <button type="button" ref={trigger} className="btn btn-outline" onClick={start}>
      {reviewed ? 'Replay workspace guide' : 'Start workspace guide'}
    </button>
    <dialog ref={dialog} aria-labelledby="workspace-guide-title" onClose={finish}>
      <p className="key-muted">Step {step + 1} of {steps.length}</p>
      <h2 id="workspace-guide-title" ref={heading} tabIndex={-1}>{current.title}</h2>
      {current.content}
      <div className="key-actions">
        {step > 0 && <button type="button" className="btn btn-outline" onClick={() => setStep(step - 1)}>Back</button>}
        <button type="button" className="btn" onClick={() => step === steps.length - 1 ? dialog.current?.close() : setStep(step + 1)}>
          {step === steps.length - 1 ? 'Done' : 'Next'}
        </button>
        {step < steps.length - 1 && <button type="button" className="btn btn-outline" onClick={() => dialog.current?.close()}>Skip intro</button>}
      </div>
    </dialog>
  </div>;
}
