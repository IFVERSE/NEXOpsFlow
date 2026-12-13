'use client';

import { useEffect, useRef, useState } from 'react';
import { priorities } from '@/app/operations-contract';
import type { Operation, Operations, Priority, Submission } from '@/app/operations-contract';
import { useStore } from '@/components/studio/lib/store';
import { Banner, EmptyState, SectionTitle } from '../ui';
import { playUiSound } from '@/components/studio/lib/sound';

const endpoint = '/api/v1/operations';
const runLabels = { queued: 'Queued', running: 'Running', succeeded: 'Completed', failed: 'Failed' } as const;
const runIcons = { queued: 'hourglass_empty', running: 'autorenew', succeeded: 'check_circle', failed: 'error' } as const;
const stepIcons = { pending: 'radio_button_unchecked', running: 'autorenew', succeeded: 'check_circle', failed: 'error', skipped: 'remove_circle_outline' } as const;
const eventLabels = {
  'request.submitted': 'Request submitted',
  'workflow.succeeded': 'Workflow completed',
  'workflow.failed': 'Workflow failed',
} as const;

async function readResponse<T>(response: Response): Promise<T> {
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Request Centre is temporarily unavailable.');
  return result as T;
}

export function RequestCentre() {
  const { notify } = useStore();
  const [data, setData] = useState<Operations>();
  const [selected, setSelected] = useState<Operation>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submission, setSubmission] = useState<Submission>();
  const [reload, setReload] = useState(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');
  const [titleError, setTitleError] = useState('');
  const [descriptionError, setDescriptionError] = useState('');
  const previousStatuses = useRef(new Map<string, string>());

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal })
      .then(readResponse<Operations>)
      .then((result) => {
        setData(result);
        setSelected((current) => result.requests.find((item) => item.id === current?.id) ?? current);
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    if (error || data?.source !== 'supabase' ||
        !data.requests.some(item => ['queued', 'running'].includes(item.run.status))) return;
    const timer = window.setTimeout(() => setReload(value => value + 1), 5000);
    return () => window.clearTimeout(timer);
  }, [data, error]);

  useEffect(() => {
    if (!data) return;
    for (const item of data.requests) {
      const previous = previousStatuses.current.get(item.id);
      const current = item.run.status;
      if (previous && previous !== current) {
        if (current === 'running') playUiSound('execution-started');
        else if (current === 'succeeded') playUiSound('execution-completed');
        else if (current === 'failed') playUiSound('execution-failed');
      }
      previousStatuses.current.set(item.id, current);
    }
  }, [data]);

  function refresh() {
    setError('');
    setLoading(true);
    setReload((value) => value + 1);
  }

  async function submit() {
    if (submitting) return;
    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    setTitleError(cleanTitle ? '' : 'Give the request a short title, for example "Find keyword gaps for JAMB pages".');
    setDescriptionError(cleanDescription ? '' : 'Describe what you need. Include who it is for and what a good result looks like.');
    if (!cleanTitle || !cleanDescription) return;

    const same = submission?.title === cleanTitle && submission.description === cleanDescription && submission.priority === priority;
    const payload = same ? submission : { title: cleanTitle, description: cleanDescription, priority, submissionId: crypto.randomUUID() };
    setSubmission(payload);
    setError('');
    setSubmitting(true);
    try {
      const item = await readResponse<Operation>(
        await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
      );
      setSelected(item);
      setSubmission(undefined);
      setTitle('');
      setDescription('');
      setPriority('normal');
      notify('Request submitted. Status: ' + runLabels[item.run.status] + '.');
      refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit the request.');
    } finally {
      setSubmitting(false);
    }
  }

  const hosted = data?.source === 'supabase';

  return (
    <div className="stack" role="tabpanel" aria-label="Requests">
      <section className="card form-stack" aria-labelledby="new-request">
        <SectionTitle><span id="new-request">New request</span></SectionTitle>
        <p className="md-typescale-body-medium muted">
          Describe the outcome you need. Review the recorded steps and results below.
          {data && (hosted ? ' Requests are stored for your organization.' : ' Running in local development mode.')}
        </p>
        {hosted && <p className="md-typescale-body-medium muted">
          <a href="/workspace">Open agent workflows and approvals</a>. Start the title with <strong>AI:</strong> to send your description to Groq for a suggested plan.
          Leave out secrets and sensitive data. Other briefs use local formatting only.
        </p>}
        <md-outlined-text-field
          label="Request title"
          required
          maxlength={120}
          value={title}
          disabled={submitting}
          error={!!titleError}
          error-text={titleError}
          oninput={(event: Event) => {
            setTitle((event.target as HTMLInputElement).value);
            if (titleError) setTitleError('');
          }}
        />
        <md-outlined-text-field
          label="What do you need?"
          type="textarea"
          rows={4}
          required
          maxlength={4000}
          value={description}
          disabled={submitting}
          error={!!descriptionError}
          error-text={descriptionError}
          oninput={(event: Event) => {
            setDescription((event.target as HTMLInputElement).value);
            if (descriptionError) setDescriptionError('');
          }}
        />
        <md-outlined-select label="Priority" value={priority} disabled={submitting} onchange={(event: Event) => setPriority((event.target as HTMLSelectElement).value as Priority)}>
          {priorities.map((item) => (
            <md-select-option key={item} value={item} selected={item === priority}>
              <div slot="headline">{item[0].toUpperCase() + item.slice(1)}</div>
            </md-select-option>
          ))}
        </md-outlined-select>
        {error && (
          <Banner tone="error">
            {error} Check that the execution service is running, or <a href="/sign-in">sign in</a> to a connected workspace.
          </Banner>
        )}
        <div className="button-row end">
          <md-filled-button onclick={submit} disabled={loading || !data || submitting}>
            <md-icon slot="icon">{submitting ? 'hourglass_top' : 'play_arrow'}</md-icon>
            {submitting ? 'Submitting…' : hosted ? 'Queue request' : 'Submit and generate brief'}
          </md-filled-button>
        </div>
      </section>

      <section className="card" aria-labelledby="recent-requests" aria-busy={loading}>
        <SectionTitle action={<md-text-button onclick={refresh} disabled={loading || submitting}>Refresh</md-text-button>}>
          <span id="recent-requests">Recent requests</span>
        </SectionTitle>
        {loading && !data ? (
          <p className="md-typescale-body-medium muted" role="status">Loading requests…</p>
        ) : data?.requests.length ? (
          <ul className="task-list">
            {data.requests.map((item) => (
              <li key={item.id}>
                <button type="button" className={'task-row request-row' + (selected?.id === item.id ? ' is-selected' : '')} aria-pressed={selected?.id === item.id} onClick={() => setSelected(item)}>
                  <md-ripple />
                  <md-focus-ring />
                  <span className="task-row-main">
                    <span className="md-typescale-title-medium">{item.title}</span>
                    <span className="md-typescale-body-small task-row-meta">{new Date(item.createdAt).toLocaleString()}</span>
                  </span>
                  <span className={'status-badge run-' + item.run.status}>
                    <md-icon aria-hidden="true">{runIcons[item.run.status]}</md-icon>
                    <span className="md-typescale-label-medium">{runLabels[item.run.status]}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="add_task" title="No requests yet">
            Submit your first request above. You will see each step as it runs, then the finished brief.
          </EmptyState>
        )}
      </section>

      {selected && (
        <section className="card stack-sm" aria-labelledby="request-run">
          <SectionTitle><span id="request-run">{selected.title}</span></SectionTitle>
          <p className="md-typescale-body-medium muted" role="status">Workflow {runLabels[selected.run.status].toLowerCase()}</p>
          {selected.run.status === 'running' || selected.run.status === 'queued' ? <md-linear-progress indeterminate aria-label="Workflow running" /> : null}

          <h3 className="md-typescale-title-medium">What ran</h3>
          {selected.run.steps.length ? (
            <ol className="step-list">
              {selected.run.steps.map((step, index) => (
                <li key={index}>
                  <md-icon aria-hidden="true">{stepIcons[step.status]}</md-icon>
                  <span className="md-typescale-body-large">{data?.tools.find((tool) => tool.id === step.toolId)?.title ?? step.toolId}</span>
                  <span className="md-typescale-label-medium muted">{step.status}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="md-typescale-body-medium muted">No tool steps have been recorded yet.</p>
          )}

          {selected.deliverable && (
            <>
              <h3 className="md-typescale-title-medium">{selected.deliverable.title}</h3>
              <p className="md-typescale-body-large request-brief">{selected.deliverable.content}</p>
            </>
          )}

          <h3 className="md-typescale-title-medium">History</h3>
          <ul className="history">
            {selected.events.map((event) => (
              <li key={event.type}>
                <md-icon aria-hidden="true">history</md-icon>
                <div>
                  <p className="md-typescale-title-small">{eventLabels[event.type]}</p>
                  <p className="md-typescale-body-small muted"><time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time></p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
