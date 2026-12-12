'use client';

import { useActionState, useState } from 'react';
import type { ActionState } from './actions';

export type WorkspaceAction = (previous: ActionState, form: FormData) => Promise<ActionState>;

function Feedback({ state }: { state: ActionState }) {
  return state ? <p role={state.kind === 'error' ? 'alert' : 'status'}>{state.message}</p> : null;
}

export function QuickWorkspaceAction({
  action, id, operation, complete,
}: { action: WorkspaceAction; id: string; operation: 'complete_task' | 'begin_review'; complete?: boolean }) {
  const [state, submit, pending] = useActionState(action, null);
  return <form className="workspace-form" action={submit} aria-busy={pending}>
    <input type="hidden" name="recordId" value={id} />
    <input type="hidden" name="workspaceAction" value={operation} />
    {!complete && <button className="btn btn-outline" disabled={pending}>
      {pending ? 'Saving…' : operation === 'begin_review' ? 'Start review' : 'Mark complete'}
    </button>}
    <Feedback state={state} />
  </form>;
}

export function DeliverableForm({
  action, id, existing,
}: { action: WorkspaceAction; id: string; existing?: { title: string; body: string } }) {
  const [state, save, pending] = useActionState(action, null);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [body, setBody] = useState(existing?.body ?? '');
  return <form className="workspace-form" action={save} aria-busy={pending}>
    <input type="hidden" name="recordId" value={id} />
    <fieldset disabled={pending}>
      <label>Title (120 characters maximum)<input name="title" required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label>Deliverable text (8,000 characters maximum)<textarea name="body" required maxLength={8000} rows={4} value={body} onChange={(event) => setBody(event.target.value)} /></label>
      <div className="key-actions">
        <button className="btn" name="workspaceAction" value="submit">{pending ? 'Saving…' : 'Submit deliverable'}</button>
        <button className="btn btn-outline" name="workspaceAction" value="save_draft">Save draft</button>
      </div>
    </fieldset>
    <Feedback state={state} />
  </form>;
}

export function ReviewForm({ action, id }: { action: WorkspaceAction; id: string }) {
  const [state, submit, pending] = useActionState(action, null);
  const [decision, setDecision] = useState('');
  const [comment, setComment] = useState('');
  return <form className="workspace-form" action={submit} aria-busy={pending}>
    <input type="hidden" name="recordId" value={id} />
    <input type="hidden" name="workspaceAction" value="decide" />
    <fieldset disabled={pending}>
      <label>Review decision
        <select name="decision" required value={decision} onChange={(event) => setDecision(event.target.value)}>
          <option value="">Choose a decision</option>
          <option value="approved">Approve</option>
          <option value="changes_requested">Request changes</option>
          <option value="rejected">Reject</option>
        </select>
      </label>
      <label>Review feedback<textarea name="comment" required={decision !== '' && decision !== 'approved'} maxLength={2000} rows={3} value={comment} onChange={(event) => setComment(event.target.value)} /></label>
      <button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Save review decision'}</button>
    </fieldset>
    <Feedback state={state} />
  </form>;
}
