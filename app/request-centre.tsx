'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { priorities } from './operations-contract';
import type { Operation, Operations, Priority, Submission } from './operations-contract';

const endpoint = '/api/v1/operations';
const runLabels = { queued: 'Queued', running: 'Running', succeeded: 'Completed', failed: 'Failed' };
const eventLabels = {
  'request.submitted': 'Request submitted',
  'workflow.succeeded': 'Workflow completed',
  'workflow.failed': 'Workflow failed',
};

async function readResponse<T>(response: Response): Promise<T> {
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Request Centre is temporarily unavailable.');
  return result as T;
}

export function RequestCentre() {
  const [data, setData] = useState<Operations>();
  const [selected, setSelected] = useState<Operation>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submission, setSubmission] = useState<Submission>();
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal })
      .then(readResponse<Operations>)
      .then((result) => {
        setData(result);
        setSelected((current) => result.requests.find(item => item.id === current?.id) ?? current);
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reload]);

  function refresh() {
    setError('');
    setLoading(true);
    setReload((value) => value + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const title = String(fields.get('title')).trim();
    const description = String(fields.get('description')).trim();
    const priority = fields.get('priority') as Priority;
    const sameSubmission = submission?.title === title && submission.description === description && submission.priority === priority;
    const payload = sameSubmission ? submission : { title, description, priority, submissionId: crypto.randomUUID() };
    setSubmission(payload);
    setError('');
    setSubmitting(true);
    try {
      const item = await readResponse<Operation>(await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }));
      setSelected(item);
      setSubmission(undefined);
      form.reset();
      refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit the request.');
    } finally {
      setSubmitting(false);
    }
  }

  return <section className="key-page request-centre" aria-labelledby="request-centre-title">
    <header className="key-heading">
      <div>
        <h1 id="request-centre-title">Request Centre</h1>
        <p>{data?.source === 'supabase' ? 'Organization requests · Request brief workflow' : data ? 'Local development execution · Request brief workflow' : 'Request brief workflow'}</p>
      </div>
      {data?.source === 'supabase' && <form action="/api/v1/session" method="post">
        <button className="btn btn-outline" name="action" value="sign-out">Sign out</button>
      </form>}
    </header>
    {error && <p role="alert">{error} <a href="/sign-in">Sign in</a></p>}
    <form className="card key-form" onSubmit={submit}>
      <fieldset className="key-form" disabled={submitting}>
        <label>Title<input name="title" required maxLength={120} /></label>
        <label>Describe your request<textarea name="description" rows={4} required maxLength={4000} /></label>
        <label>Priority<select name="priority" defaultValue="normal">{priorities.map(priority =>
          <option key={priority} value={priority}>{priority[0].toUpperCase() + priority.slice(1)}</option>,
        )}</select></label>
        <button className="btn" disabled={loading || !data}>{submitting ? 'Submitting…' : data?.source === 'supabase' ? 'Queue request' : 'Submit and generate brief'}</button>
      </fieldset>
    </form>
    <section className="card request-history" aria-labelledby="request-history-title" aria-busy={loading}>
      <h2 id="request-history-title">Recent requests</h2>
      {(error || data?.source === 'supabase') && <button type="button" className="btn btn-outline" onClick={refresh} disabled={loading || submitting}>Refresh requests</button>}
      {loading && <p role="status">Loading requests…</p>}
      {data?.requests.length === 0 && !loading && <p>Submit a request to generate your first brief.</p>}
      {!!data?.requests.length && <ul>{data.requests.map(item =>
        <li key={item.id}><button type="button" className="text-button" aria-pressed={selected?.id === item.id} onClick={() => setSelected(item)}>
          {item.title} · {runLabels[item.run.status]}
        </button></li>,
      )}</ul>}
    </section>
    {selected && <section className="card request-history" aria-labelledby="request-run-title">
      <h2 id="request-run-title">{selected.title}</h2>
      <p role="status">Workflow {runLabels[selected.run.status].toLowerCase()}</p>
      {!!selected.run.steps.length && <><h3>Tool execution</h3>
      <ol>{selected.run.steps.map((step, index) => <li key={index}>
        {data?.tools.find(tool => tool.id === step.toolId)?.title ?? step.toolId} · {step.status}
      </li>)}</ol></>}
      {selected.deliverable && <>
        <h3>{selected.deliverable.title}</h3>
        <p className="request-brief">{selected.deliverable.content}</p>
      </>}
      <h3>History</h3>
      <ul>{selected.events.map(event => <li key={event.type}>
        {eventLabels[event.type]} · <time dateTime={event.at}>{new Date(event.at).toLocaleString()}</time>
      </li>)}</ul>
    </section>}
  </section>;
}
