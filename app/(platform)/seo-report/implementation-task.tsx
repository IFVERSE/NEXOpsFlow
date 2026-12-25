'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { createExamticeSeoTask } from './actions';

type TaskState = { error?: string; taskId?: string; href?: string };

export function ImplementationTask({ canCreate }: { canCreate: boolean }) {
  const [state, action, pending] = useActionState<TaskState, FormData>(async () => {
    return createExamticeSeoTask();
  }, {});

  return <div className="seo-report-task-action">
    {canCreate ? <form action={action}>
      <button className="btn" type="submit" disabled={pending}>{pending ? 'Creating task…' : 'Create Engineering task from this finding'}</button>
    </form> : <p><Link href="/sign-in?returnTo=seo-report">Sign in as Super Admin</Link> to create this task.</p>}
    {state.error && <p role="alert" className="seo-report-notice">{state.error}</p>}
    {state.taskId && <p role="status" className="seo-report-success">Engineering task created: <Link href={state.href ?? '/workspace'}>Open Engineering tasks</Link> · task ID {state.taskId}</p>}
  </div>;
}
