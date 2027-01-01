'use client';

import { useCallback, useEffect, useState } from 'react';
import { command } from './agent';

type Provider = { id: string; name: string; category: string; status: string; details: string };
type Category = { id: string; name: string; status: string; details: string };
type Observation = { id: string; prompt: string; provider: string; model: string; observed_at: string; response: string; cited_urls: string[]; mentioned_brands: { name: string; mentioned: boolean; evidence: string }[]; limitations: string[] };
type Crux = { provider: string; observed_at: string; record_returned: boolean; eligibility: string; metrics: Record<string, unknown>; limitation: string };
type WorkflowRun = { id: string; status: string; waiting_for?: string; approval_id?: string; steps: { step: string; tool?: string; status: string; output?: Record<string, unknown>; proposal?: Record<string, unknown> }[] };

const row = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};

export default function SearchIntelligencePanel({ workspace, role }: { workspace: string; role: string }) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [crux, setCrux] = useState<Crux>();
  const [workflow, setWorkflow] = useState<WorkflowRun>();
  const admin = role === 'admin';

  const refresh = useCallback(async () => {
    const catalog = await command(workspace, { action: 'tool_catalog' });
    if (catalog.data) {
      setProviders((catalog.data as { providers: Provider[] }).providers ?? []);
      setCategories((catalog.data as { categories: Category[] }).categories ?? []);
    }
    if (admin) {
      const history = await command(workspace, { action: 'ai_visibility_list' });
      if (history.data) setObservations((history.data as { observations: Observation[] }).observations ?? []);
    }
  }, [workspace, admin]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function observe(form: FormData) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await command(workspace, {
        action: 'ai_visibility_observe', prompt: String(form.get('prompt') ?? ''),
        brand_names: String(form.get('brands') ?? '').split(',').map(item => item.trim()).filter(Boolean),
        region: String(form.get('region') ?? ''), language: String(form.get('language') ?? ''),
        consent: form.has('consent'), idempotency_key: crypto.randomUUID(),
      });
      if (result.error) throw Error(result.error);
      setNotice('Observation recorded from the configured Grok API call.');
      await refresh();
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function queryCrux(form: FormData) {
    if (busy) return;
    setBusy(true); setError(''); setNotice(''); setCrux(undefined);
    try {
      const result = await command(workspace, {
        action: 'crux_query', target_url: String(form.get('url') ?? ''),
        ...(String(form.get('form_factor') ?? '') ? { form_factor: String(form.get('form_factor')) } : {}),
        consent: form.has('consent'), idempotency_key: crypto.randomUUID(),
      });
      if (result.error) throw Error(result.error);
      setCrux(row(result.data).result as Crux);
      setNotice('CrUX provider response recorded in tool execution history.');
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function runWorkflow(form: FormData) {
    if (busy) return;
    setBusy(true); setError(''); setNotice(''); setWorkflow(undefined);
    try {
      const result = await command(workspace, {
        action: 'tool_workflow_run', prompt: String(form.get('prompt') ?? ''),
        brand_names: String(form.get('brands') ?? '').split(',').map(item => item.trim()).filter(Boolean),
        region: String(form.get('region') ?? ''), language: String(form.get('language') ?? ''),
        target_url: String(form.get('url') ?? ''),
        ...(String(form.get('form_factor') ?? '') ? { form_factor: String(form.get('form_factor')) } : {}),
        consent: form.has('consent'), idempotency_key: crypto.randomUUID(),
      });
      if (result.error) throw Error(result.error);
      setWorkflow(row(result.data) as unknown as WorkflowRun);
      setNotice('Independent provider steps completed. Review the recorded evidence before approving this workflow.');
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function approveWorkflow() {
    if (!workflow?.approval_id || !workflow.waiting_for || busy) return;
    setBusy(true); setError('');
    try {
      const result = await command(workspace, { action: 'tool_workflow_approve', workflow_run_id: workflow.id,
        approved_step: workflow.waiting_for, approval_id: workflow.approval_id });
      if (result.error) throw Error(result.error);
      setWorkflow(row(result.data) as unknown as WorkflowRun);
      setNotice('Human review approval recorded in the workflow history.');
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  return <section className="card key-form p-5 min-w-0" aria-labelledby="search-intel-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs uppercase tracking-widest opacity-70">Search intelligence</p><h3 id="search-intel-title">Tools and provider readiness</h3>
        <p>Recorded observations come from actual provider calls. AI answer visibility is variable evidence, not a guaranteed ranking.</p></div>
      <button className="btn btn-outline" onClick={() => void refresh()}>Refresh status</button>
    </div>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <ul className="search-intelligence-provider-list grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-live="polite">
      {providers.length ? providers.map(provider => <li className="rounded-xl border p-4 min-w-0" key={provider.id}>
        <div className="flex items-start justify-between gap-2"><strong>{provider.name}</strong><span className="shrink-0 text-xs">{provider.status}</span></div>
        <p className="text-sm opacity-75">{provider.details}</p><span className="text-xs opacity-60">{provider.category.replaceAll('_', ' ')}</span>
      </li>) : <>
        <li className="search-intelligence-provider-placeholder rounded-xl border p-4" role="status">Checking provider readiness…</li>
        <li className="search-intelligence-provider-placeholder rounded-xl border p-4" aria-hidden="true" />
        <li className="search-intelligence-provider-placeholder rounded-xl border p-4" aria-hidden="true" />
      </>}
    </ul>
    <details className="rounded-xl border p-4"><summary>Search Intelligence domains and maturity</summary>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{categories.map(category => <li className="rounded-lg border p-3" key={category.id}>
        <strong>{category.name}</strong><p className="text-sm">{category.status}</p><p className="text-sm opacity-75">{category.details}</p>
      </li>)}</ul>
    </details>
    <p className="text-sm">llms.txt is optional documentation. It does not guarantee indexing or AI citations.</p>

    {admin ? <div className="grid gap-5 lg:grid-cols-2">
      <form className="key-form rounded-xl border p-4 lg:col-span-2" onSubmit={event => { event.preventDefault(); void runWorkflow(new FormData(event.currentTarget)); }}>
        <h4>Run Search Intelligence workflow</h4>
        <p>This executes Grok web research and CrUX field-data queries concurrently, records each tool run, then pauses for your evidence review.</p>
        <div className="grid gap-3 lg:grid-cols-2"><label>Research prompt<textarea name="prompt" required minLength={5} maxLength={1200} /></label>
          <label>Public HTTPS page URL<input name="url" type="url" placeholder="https://example.com/page" required maxLength={2048} /></label></div>
        <div className="grid gap-3 sm:grid-cols-3"><label>Brands to check<input name="brands" maxLength={600} placeholder="Comma-separated" /></label>
          <label>Region<input name="region" maxLength={80} /></label><label>Language<input name="language" maxLength={40} /></label></div>
        <label>CrUX form factor<select name="form_factor"><option value="">All available</option><option>PHONE</option><option>DESKTOP</option><option>TABLET</option></select></label>
        <label className="flex items-start gap-3"><input type="checkbox" name="consent" required className="mt-1" /><span>This sends the prompt to xAI and queries Google CrUX. Provider usage may incur charges. These observations do not represent guaranteed rankings.</span></label>
        <button className="btn" disabled={busy}>Run both provider tools</button>
        {workflow && <div className="rounded-xl border p-4"><strong>Workflow {workflow.status}</strong>
          {workflow.steps?.map(step => <details key={step.step}><summary>{step.step} · {step.status}</summary>
            {step.proposal && <><strong>Reviewed proposal</strong><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words">{JSON.stringify(step.proposal, null, 2)}</pre></>}
            {step.output && <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words">{JSON.stringify(step.output, null, 2)}</pre>}</details>)}
          {workflow.status === 'waiting_approval' && <button type="button" className="btn btn-outline mt-3" disabled={busy} onClick={() => void approveWorkflow()}>Approve evidence review</button>}
        </div>}
      </form>
      <form className="key-form rounded-xl border p-4" onSubmit={event => { event.preventDefault(); void observe(new FormData(event.currentTarget)); }}>
        <h4>Observe Grok web-search response</h4>
        <label>Research prompt<textarea name="prompt" required minLength={5} maxLength={1200} /></label>
        <label>Brand names to check<input name="brands" maxLength={600} placeholder="Comma-separated" /></label>
        <div className="grid gap-3 sm:grid-cols-2"><label>Region<input name="region" maxLength={80} /></label><label>Language<input name="language" maxLength={40} /></label></div>
        <label className="flex items-start gap-3"><input type="checkbox" name="consent" required className="mt-1" /><span>This sends the prompt to xAI and may incur API charges. The API observation may differ from consumer AI products.</span></label>
        <button className="btn" disabled={busy}>Record one observation</button>
      </form>
      <form className="key-form rounded-xl border p-4" onSubmit={event => { event.preventDefault(); void queryCrux(new FormData(event.currentTarget)); }}>
        <h4>Query CrUX field metrics</h4>
        <label>Public HTTPS page URL<input name="url" type="url" placeholder="https://example.com/page" required maxLength={2048} /></label>
        <label>Form factor<select name="form_factor"><option value="">All available</option><option>PHONE</option><option>DESKTOP</option><option>TABLET</option></select></label>
        <label className="flex items-start gap-3"><input type="checkbox" name="consent" required className="mt-1" /><span>Query Google’s CrUX API using the configured project key.</span></label>
        <button className="btn btn-outline" disabled={busy}>Query field data</button>
        {crux && <div className="rounded-lg border p-3"><strong>{crux.record_returned ? 'Record returned' : 'No record returned; eligibility unknown'}</strong>
          <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all">{JSON.stringify(crux.metrics, null, 2)}</pre><p>{crux.limitation}</p></div>}
      </form>
    </div> : <p>Provider runs require the workspace administrator role. Members can inspect this catalog.</p>}

    {admin && <div className="grid gap-3"><h4>Recorded AI answer observations</h4>
      {observations.map(item => <details className="rounded-xl border p-4" key={item.id}>
        <summary>{item.prompt} · {item.provider} · {new Date(item.observed_at).toLocaleString()}</summary>
        <p>Model: {item.model}</p><pre className="whitespace-pre-wrap break-words">{item.response}</pre>
        {!!item.cited_urls.length && <section><strong>Provider citations</strong><ul>{item.cited_urls.map(url => <li key={url}><a href={url} target="_blank" rel="noreferrer">{url}</a></li>)}</ul></section>}
        {!!item.mentioned_brands.length && <section><strong>Brand evidence</strong>{item.mentioned_brands.map(brand => <p key={brand.name}>{brand.name}: {brand.mentioned ? 'mentioned' : 'not found'} · {brand.evidence}</p>)}</section>}
        <ul>{item.limitations.map(limitation => <li key={limitation}>{limitation}</li>)}</ul>
      </details>)}
      {!observations.length && <p>No provider observations recorded for this workspace.</p>}
    </div>}
  </section>;
}
