'use client';

import { useState } from 'react';
import { dateLabel, isOverdue, useStore } from '@/components/studio/lib/store';
import type { Task } from '@/components/studio/lib/store';
import { currentUser, statusLabels, workspaces } from '@/components/studio/lib/workspace-data';
import { Banner, EmptyState, InlineHelp, StatusBadge, WorkflowProgress } from '../ui';

function nextAction(task: Task, canReview: boolean) {
  if (task.status === 'Approved') return { tone: 'success' as const, text: 'Approved. Nothing more to do on this task.' };
  if (task.status === 'In review') {
    return canReview
      ? { tone: 'info' as const, text: 'Your decision is needed. Read the deliverable, then approve it or request changes.' }
      : { tone: 'info' as const, text: 'Submitted. A reviewer will approve it or ask for changes.' };
  }
  if (task.mine === false) return { tone: 'info' as const, text: 'The task owner is preparing this deliverable.' };
  return { tone: 'info' as const, text: 'Next step: write your deliverable, then submit it for review.' };
}

export function TaskDetail({ id }: { id: string }) {
  const { tasks, saveDraft: persistDraft, submitTask, reviewTask, notify, canReview: reviewer } = useStore();
  const [busy, setBusy] = useState(false);
  const task = tasks.find((item) => item.id === id);
  const [draft, setDraft] = useState(task?.draft ?? '');
  const [feedback, setFeedback] = useState('');
  const [draftError, setDraftError] = useState('');
  const [feedbackError, setFeedbackError] = useState('');

  if (!task) {
    return (
      <EmptyState icon="search_off" title="Task unavailable" action={<md-filled-tonal-button onclick={() => (window.location.hash = 'tasks')}>Back to tasks</md-filled-tonal-button>}>
        This task is outside the active organization or has been removed.
      </EmptyState>
    );
  }

  const version = task.version ?? 0;
  const canReview = reviewer && !task.mine;
  const editable = task.mine !== false && (task.status === 'To do' || task.status === 'In progress');
  const action = nextAction(task, canReview);

  async function run(work: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      notify(success);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'That did not go through. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function saveDraft() {
    if (task) void run(() => persistDraft(task, draft), 'Draft saved.');
  }

  function submit() {
    if (!task) return;
    if (!draft.trim()) {
      setDraftError('Write your deliverable before submitting. A short draft is fine; you can edit it until it is approved.');
      return;
    }
    void run(() => submitTask(task, draft), 'Submitted for review. A reviewer will approve it or ask for changes.');
  }

  function approve() {
    if (!task) return;
    void run(async () => {
      await reviewTask(task, 'approve', feedback);
      setFeedback('');
    }, 'Approved. The outcome is recorded in Deliverables.');
  }

  function requestRevision() {
    if (!task) return;
    if (!feedback.trim()) {
      setFeedbackError('Add a short note so the contributor knows what to change.');
      return;
    }
    void run(async () => {
      await reviewTask(task, 'revise', feedback);
      setFeedback('');
      setFeedbackError('');
    }, 'Changes requested. The contributor can see your note.');
  }

  return (
    <div className="stack">
      <nav aria-label="Breadcrumb" className="breadcrumb md-typescale-body-medium">
        <a href="#tasks">Tasks &amp; Workflow</a>
        <md-icon aria-hidden="true">chevron_right</md-icon>
        <span>{workspaces[task.workspace]?.name}</span>
      </nav>
      <header className="page-header">
        <div>
          <h1 id="page-title" className="md-typescale-headline-medium">{task.title}</h1>
          <p className="md-typescale-body-large page-subtitle">{task.description || 'No description has been added.'}</p>
        </div>
        <div className="page-actions"><StatusBadge status={task.status} overdue={isOverdue(task)} /></div>
      </header>

      <Banner tone={action.tone}>{action.text}</Banner>

      <div className="two-col detail-grid">
        <div className="stack">
          <section className="card" aria-labelledby="workflow-h">
            <h2 id="workflow-h" className="md-typescale-title-large">Workflow progress</h2>
            <WorkflowProgress task={task} detailed />
          </section>

          <section className="card form-stack" aria-labelledby="deliverable-h">
            <h2 id="deliverable-h" className="md-typescale-title-large">Your deliverable</h2>
            <InlineHelp label="What is a deliverable?">
              <p>It is the result of this task, for example a written brief or a list of keywords. Write it here and submit it. Nothing is sent until you choose Submit for review.</p>
            </InlineHelp>
            <md-outlined-text-field
              label="Deliverable"
              type="textarea"
              rows={9}
              value={draft}
              disabled={!editable}
              error={!!draftError}
              error-text={draftError}
              supporting-text={editable ? 'Text deliverables are supported today. File uploads are not connected yet.' : task.status === 'In review' ? 'Locked while it is being reviewed.' : 'Approved and locked.'}
              oninput={(event: Event) => {
                setDraft((event.target as HTMLInputElement).value);
                if (draftError) setDraftError('');
              }}
            />
            {editable && (
              <div className="button-row end">
                <md-text-button onclick={saveDraft} disabled={busy}>Save draft</md-text-button>
                <md-filled-button onclick={submit} disabled={busy}>
                  <md-icon slot="icon">send</md-icon>
                  Submit for review
                </md-filled-button>
              </div>
            )}
          </section>
        </div>

        <div className="stack">
          <section className="card" aria-labelledby="details-h">
            <h2 id="details-h" className="md-typescale-title-large">Details</h2>
            <dl className="details">
              <div><dt className="md-typescale-label-large">Owner</dt><dd className="md-typescale-body-large">{task.mine === undefined ? currentUser.name : task.mine ? 'You' : 'Organization member'}</dd></div>
              <div><dt className="md-typescale-label-large">Workspace</dt><dd className="md-typescale-body-large">{workspaces[task.workspace]?.name}</dd></div>
              <div><dt className="md-typescale-label-large">Due</dt><dd className="md-typescale-body-large">{dateLabel(task.due, true)}</dd></div>
              <div><dt className="md-typescale-label-large">Status</dt><dd className="md-typescale-body-large">{statusLabels[task.status]}</dd></div>
              <div><dt className="md-typescale-label-large">Version</dt><dd className="md-typescale-body-large">{version ? 'v' + version : 'Not submitted'}</dd></div>
            </dl>
          </section>

          {canReview && (
            <section className="card form-stack" aria-labelledby="review-h">
              <h2 id="review-h" className="md-typescale-title-large">Review and approve</h2>
              {task.status === 'In review' ? (
                <>
                  <md-outlined-text-field
                    label="Note for the contributor"
                    type="textarea"
                    rows={3}
                    value={feedback}
                    error={!!feedbackError}
                    error-text={feedbackError}
                    supporting-text="Required when requesting changes"
                    oninput={(event: Event) => {
                      setFeedback((event.target as HTMLInputElement).value);
                      if (feedbackError) setFeedbackError('');
                    }}
                  />
                  <div className="button-row end">
                    <md-outlined-button onclick={requestRevision} disabled={busy}>Request changes</md-outlined-button>
                    <md-filled-button onclick={approve} disabled={busy}>
                      <md-icon slot="icon">verified</md-icon>
                      Approve
                    </md-filled-button>
                  </div>
                </>
              ) : (
                <p className="md-typescale-body-medium muted">Approval is available once a deliverable has been submitted for review.</p>
              )}
            </section>
          )}

          <section className="card" aria-labelledby="history-h">
            <h2 id="history-h" className="md-typescale-title-large">History</h2>
            {task.history?.length ? (
              <ul className="history">
                {task.history.map((entry, index) => (
                  <li key={index}>
                    <md-icon aria-hidden="true">{entry.label === 'Approved' ? 'check_circle' : entry.label === 'Revision requested' ? 'edit' : 'upload'}</md-icon>
                    <div>
                      {entry.content ? (
                        <details>
                          <summary className="md-typescale-title-small">{entry.label}</summary>
                          <p className="md-typescale-body-medium history-content">{entry.content}</p>
                        </details>
                      ) : (
                        <p className="md-typescale-title-small">{entry.label}</p>
                      )}
                      <p className="md-typescale-body-small muted">{entry.note || (entry.at ? dateLabel(entry.at, true) : '')}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="md-typescale-body-medium muted">No submissions yet. Your first submission will be recorded here.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
