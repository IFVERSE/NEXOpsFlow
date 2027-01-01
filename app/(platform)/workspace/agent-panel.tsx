'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import defaultProduct from '@/backend/intelligence/nexops/default_product.json';
import { command, workerHealth } from './agent';
import SearchIntelligencePanel from './search-intelligence-panel';

type Run = { id: string; text: string; type: string; status: string; queue?: string };
type Detail = {
  id: string; status: string; owner: boolean; website?: string; queue?: string;
  tasks: { key: string; title: string; kind: string; status: string; attempts: number }[];
  questions: { id: string; question: string; options: string[] }[];
  approvals: { id: string; status: string; hash: string; risk: string; subject?: Record<string, unknown>; next_steps?: string[]; note?: string }[];
  deliverables: { id: string; title: string; kind?: string; content: unknown; version: number }[];
  events: { type: string; ts: number }[];
};
type Worker = { state: string; last_poll_at: number | null; last_heartbeat_at: number | null; busy: boolean; has_error: boolean };
const labels: Record<string, string> = {
  general: 'Human task and report', content_brief: 'Content brief with Groq',
  content_gap: 'Competitor content gap and original draft',
  seo_optimize: 'SEO metadata and content optimization (Groq)',
  competitor_watch: 'Competitor watch scan',
  seo_audit: 'Website SEO audit', monitor: 'Website check',
};
const pretty = (s: string) => s.replaceAll('_', ' ');
const record = (value: unknown): Record<string, unknown> | undefined => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const stringItems = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

export default function AgentPanel({ workspace, role, area, sites = [] }: { workspace: string; role: string; area: string; sites?: { id: string; domain: string }[] }) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [detail, setDetail] = useState<Detail>();
  const [selected, setSelected] = useState('');
  const [kind, setKind] = useState('general');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reply, setReply] = useState('');
  const [workers, setWorkers] = useState<Record<string, Worker>>({});
  const [workerError, setWorkerError] = useState('');
  const [workerLoading, setWorkerLoading] = useState(true);
  const [workerCheckedAt, setWorkerCheckedAt] = useState(0);
  const submission = useRef('');
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    try {
      const list = await command(workspace, { action: 'list' });
      if (list.error) throw Error(list.error);
      const rows: Run[] = list.data.runs;
      rows.sort((a, b) => Number(b.status === 'needs_approval') - Number(a.status === 'needs_approval'));
      const id = rows.find(r => r.id === selected)?.id ?? rows[0]?.id;
      const next = id ? await command(workspace, { action: 'view', request: id }) : undefined;
      if (next?.error) throw Error(next.error);
      if (current === generation.current) { setRuns(rows); setDetail(next?.data); }
    } catch (err) {
      if (current === generation.current) { setError((err as Error).message); setDetail(undefined); setRuns([]); }
    } finally { if (current === generation.current) setLoading(false); }
  }, [workspace, selected]);
  const refreshWorkers = useCallback(async () => {
    const result = await workerHealth(workspace);
    setWorkerCheckedAt(Date.now());
    if (!result.data) {
      setWorkers({});
      setWorkerError(result.error ?? 'Worker status is temporarily unavailable.');
    } else {
      setWorkers(result.data.workers as Record<string, Worker>);
      setWorkerError('');
    }
    setWorkerLoading(false);
  }, [workspace]);
  useEffect(() => {
    void refresh();
    return () => { generation.current++; };
  }, [refresh]);
  useEffect(() => {
    if (area !== 'tools') return;
    void refreshWorkers();
    const timer = setInterval(() => void refreshWorkers(), 60000);
    return () => clearInterval(timer);
  }, [area, refreshWorkers]);
  useEffect(() => {
    if (busy || error || !runs.some(r => ['planned', 'running'].includes(r.status) || ['queued', 'leased'].includes(r.queue ?? ''))) return;
    const timer = setTimeout(refresh, 5000);
    return () => clearTimeout(timer);
  }, [refresh, runs, busy, error]);

  async function act(input: Record<string, string | boolean | string[]>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await command(workspace, { request: detail?.id ?? '', ...input });
      if (result.error) throw Error(result.error);
      if (input.action === 'ask') setReply(result.data.reply);
      else if (input.action === 'export') {
        const href = URL.createObjectURL(new Blob([JSON.stringify(result.data, null, 2)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = href;
        link.download = `nexopsflow-approved-plan-${detail?.id ?? 'workflow'}.json`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(href), 1000);
        setReply('Approved implementation plan downloaded. Review and deploy it through your website repository.');
        await refresh();
      }
      else if (input.action === 'create') {
        submission.current = '';
        setReply('');
        setDetail(undefined);
        setSelected(result.data.id);
      } else await refresh();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  const canAct = detail?.owner || role === 'admin';
  const actionForm = (action: string, target: string, label: string, options: string[] = []) =>
    <form key={target} className="key-form" onSubmit={event => {
      event.preventDefault();
      void act({ action, target, value: String(new FormData(event.currentTarget).get('value')), consent: action === 'ask' });
    }}>
      <label>{label}{options.length ? <select name="value">{options.map(o => <option key={o}>{o}</option>)}</select> :
        <textarea name="value" required maxLength={action === 'answer' ? 64000 : 2000} />}</label>
      <button className="btn btn-outline" disabled={busy}>{action === 'ask' ? 'Ask Groq' : 'Submit'}</button>
    </form>;

  return <section className="card key-form p-5 min-w-0" aria-label="Agent workflows">
    {area === 'tools' && <section className="rounded-xl border p-4 worker-status-panel" aria-labelledby="worker-status-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-xs uppercase tracking-widest opacity-70">Live processing</p>
          <h3 id="worker-status-title">Background workers</h3>
          <p className="text-sm opacity-75">Fresh heartbeats confirm a worker can reach the shared queue database. Completed work is shown in the workflow history below.</p>
        </div>
        <button type="button" className="btn btn-outline" disabled={workerLoading} onClick={() => { setWorkerLoading(true); void refreshWorkers(); }}>
          {workerLoading ? 'Checking workers…' : 'Refresh worker status'}
        </button>
      </div>
      <ul className="mt-3 grid gap-3 sm:grid-cols-3" aria-live="polite">
        {[
          ['intelligence', 'Intelligence workflows'],
          ['seo', 'SEO checks'],
          ['brief', 'Brief generation'],
        ].map(([name, label]) => {
          const worker = workers[name];
          const heartbeat = worker?.last_heartbeat_at;
          const age = heartbeat ? Math.max(0, Math.floor(Date.now() / 1000 - heartbeat)) : null;
          const fresh = age !== null && age <= 120;
          const state = workerError ? 'Status unavailable' : !worker ? 'Not reported' : worker.has_error ? 'Needs attention' : !fresh ? 'No recent heartbeat' : worker.busy || worker.state === 'busy' ? 'Processing work' : `Live · ${pretty(worker.state)}`;
          const tone = worker?.has_error ? 'text-red-700' : fresh ? 'text-emerald-700' : 'text-amber-700';
          return <li className="rounded-lg border p-3" key={name}>
            <strong>{label}</strong>
            <p className={tone} role="status" title={workerError || undefined}>{workerLoading && !worker ? 'Checking…' : state}</p>
            <p className="text-xs opacity-70">{age === null ? 'Heartbeat not recorded' : `Last database heartbeat ${age < 60 ? `${age}s` : `${Math.floor(age / 60)}m`} ago`}</p>
          </li>;
        })}
      </ul>
      {workerCheckedAt > 0 && <p className="mt-2 text-xs opacity-60">Status checked {new Date(workerCheckedAt).toLocaleTimeString()} · free service may wake after idle time.</p>}
    </section>}
    {area === 'tools' && <SearchIntelligencePanel workspace={workspace} role={role} />}
    <div className="flex flex-wrap items-center justify-between gap-2"><h2>Agent workflows</h2>
      <button className="btn btn-outline" disabled={busy} onClick={() => { setError(''); void refresh(); }}>Refresh workflows</button>
    </div>
    {area === 'tools' && <form className="key-form" onChange={() => { submission.current = ''; }} onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      submission.current ||= crypto.randomUUID();
      void act({
        action: 'create', kind, submission: submission.current, value: String(form.get('value')), consent: form.has('consent'),
        ...(kind === 'content_gap' ? {
          competitor_urls: String(form.get('competitor_urls') ?? ''), audience: String(form.get('audience') ?? ''),
          brand_voice: String(form.get('brand_voice') ?? ''), first_party_insights: String(form.get('first_party_insights') ?? ''),
          performance_observations: String(form.get('performance_observations') ?? ''), gsc_csv: String(form.get('gsc_csv') ?? ''),
        } : {}),
        ...(kind === 'seo_optimize' ? {
          target_url: String(form.get('target_url') ?? ''), primary_query: String(form.get('value') ?? ''),
          current_title: String(form.get('current_title') ?? ''), current_description: String(form.get('current_description') ?? ''),
          current_headings: String(form.get('current_headings') ?? ''), audience: String(form.get('audience') ?? ''),
          brand_voice: String(form.get('brand_voice') ?? ''), first_party_insights: String(form.get('first_party_insights') ?? ''),
          query_impressions: String(form.get('query_impressions') ?? ''), query_position: String(form.get('query_position') ?? ''),
          query_ctr: String(form.get('query_ctr') ?? ''), page_impressions: String(form.get('page_impressions') ?? ''),
          page_position: String(form.get('page_position') ?? ''), page_ctr: String(form.get('page_ctr') ?? ''),
          opportunity_components: JSON.stringify({
            search_demand: form.get('search_demand'), trend_velocity: form.get('trend_velocity'),
            ranking_gap: form.get('ranking_gap'), business_relevance: form.get('business_relevance'), competition_ease: form.get('competition_ease')
          }),
        } : {}),
        ...(kind === 'competitor_watch' ? {
          competitor_urls: String(form.get('competitor_urls') ?? ''),
          performance_observations: String(form.get('performance_observations') ?? ''),
        } : {}),
        ...(form.has('asset') ? { asset: String(form.get('asset')) } : {})
      });
    }}>
      <label>Workflow<select value={kind} onChange={e => setKind(e.target.value)}>
        {Object.entries(labels).filter(([k]) => (role === 'admin' && sites.length > 0 && ['monitor', 'seo_audit', 'seo_optimize'].includes(k)) || ['general', 'content_brief', 'content_gap', 'competitor_watch'].includes(k))
          .map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select></label>
      {role === 'admin' && !sites.length && <p>Verify a website to enable site checks.</p>}
      {['monitor', 'seo_audit', 'seo_optimize'].includes(kind) && <label>Verified website<select name="asset" required>
        {sites.map(site => <option key={site.id} value={site.id}>{site.domain}</option>)}
      </select></label>}
      <label>{kind === 'seo_optimize' ? 'Primary search query' : 'Requested outcome'}<textarea name="value" minLength={3} maxLength={2000} required /></label>
      {kind === 'seo_optimize' && <>
        <label>Target URL on the verified website<input name="target_url" type="url" placeholder={`${defaultProduct.canonical_url}page`} required maxLength={2048} /></label>
        <p>Enter the query row and page row separately from the uploaded Search Console export. The system does not assume the query belongs to this URL.</p>
        <fieldset className="grid gap-3 rounded-xl border p-4">
          <legend>Selected query row · operator-entered, unverified</legend>
          <label>Impressions<input name="query_impressions" type="number" min="30" step="1" required /></label>
          <label>Average position<input name="query_position" type="number" min="4" max="15" step="0.01" required /></label>
          <label>CTR (%)<input name="query_ctr" type="number" min="0" max="100" step="0.01" required /></label>
        </fieldset>
        <fieldset className="grid gap-3 rounded-xl border p-4">
          <legend>Selected page row · operator-entered, unverified</legend>
          <label>Impressions<input name="page_impressions" type="number" min="100" step="1" required /></label>
          <label>Average position<input name="page_position" type="number" min="4" max="15" step="0.01" required /></label>
          <label>CTR (%)<input name="page_ctr" type="number" min="0" max="100" step="0.01" required /></label>
        </fieldset>
        <fieldset className="grid gap-3 rounded-xl border p-4">
          <legend>Opportunity score components · operator-entered, unverified</legend>
          <p>Each score is 0–100 and is clearly marked unverified. All five signals are required. Only a weighted score of at least 70 advances.</p>
          <label>Search demand<input name="search_demand" type="number" min="0" max="100" step="1" required /></label>
          <label>Trend velocity<input name="trend_velocity" type="number" min="0" max="100" step="1" required /></label>
          <label>Ranking gap<input name="ranking_gap" type="number" min="0" max="100" step="1" required /></label>
          <label>Business relevance<input name="business_relevance" type="number" min="0" max="100" step="1" required /></label>
          <label>Competition ease<input name="competition_ease" type="number" min="0" max="100" step="1" required /></label>
          <p>0.35 × Search Demand + 0.25 × Trend Velocity + 0.20 × Ranking Gap + 0.10 × Business Relevance + 0.10 × Competition Ease</p>
        </fieldset>
        <label>Current title (if known)<input name="current_title" maxLength={300} /></label>
        <label>Current meta description (if known)<textarea name="current_description" rows={2} maxLength={500} /></label>
        <label>Current headings or page summary<textarea name="current_headings" rows={3} maxLength={2500} /></label>
        <label>Audience and context<textarea name="audience" rows={2} maxLength={800} /></label>
        <label>Brand voice<textarea name="brand_voice" rows={2} maxLength={2500} /></label>
        <label>First-party facts and unique value<textarea name="first_party_insights" rows={4} minLength={20} maxLength={5000} required placeholder="Verified exam details, teaching insight, examples or original resources. Do not include secrets or personal data." /></label>
        <p>Only candidates meeting the query/page filters and a complete 70/100 weighted score proceed. The GSC values and five operator-scored components stay labeled unverified until checked. Groq creates a proposal; a reviewer must approve it, and a person applies it manually.</p>
      </>}
      {kind === 'content_gap' && <>
        <label>Competitor article URLs <span>(3–5 public HTTPS pages, one per line)</span>
          <textarea name="competitor_urls" rows={4} maxLength={2000} required placeholder={'https://example.com/article-one\nhttps://another-site.com/guide\nhttps://third-site.com/resource'} />
        </label>
        <label>Who is this for, and what market or location matters?
          <textarea name="audience" rows={2} maxLength={800} placeholder="Audience, reading level, region or local context" />
        </label>
        <label>Brand voice
          <textarea name="brand_voice" rows={3} maxLength={2500} placeholder="Tone, terminology, style rules and phrases to avoid" />
        </label>
        <label>First-party evidence and unique value
          <textarea name="first_party_insights" rows={4} maxLength={5000} placeholder="Product details, case studies, original research, examples or expertise that can make this useful" />
        </label>
        <label>Optional observed performance data
          <textarea name="performance_observations" rows={4} maxLength={3000} placeholder={'Operator scores stay unverified: {"keyword":"nextjs enterprise seo","score":91}. Weighted score components: {"opportunity_components":{"search_demand":{"score":80,"source":"...","verification":"unverified"},"trend_velocity":...,"ranking_gap":...,"business_relevance":...,"competition_ease":...}}'} />
        </label>
        <p>Only opportunities scoring 70/100 or higher advance to drafting. User-entered component values are always labeled unverified; typed source or verification claims are not trusted as provider validation. Editorial approval is still required.</p>
        <details><summary>Include an optional Search Console query export</summary>
          <label>CSV with Query, Clicks, Impressions and Position columns
            <textarea name="gsc_csv" rows={5} maxLength={30000} placeholder="Paste a first-party Search Console export to ground keyword opportunities." />
          </label>
        </details>
      </>}
      {kind === 'competitor_watch' && <>
        <label>Competitor page URLs <span>(3–5 public HTTPS pages, one per line; repeat the scan to compare)</span>
          <textarea name="competitor_urls" rows={4} maxLength={2000} required placeholder={'https://example.com/article-one\nhttps://another-site.com/guide\nhttps://third-site.com/resource'} />
        </label>
        <label>Operator observations (optional JSON; always unverified)
          <textarea name="performance_observations" rows={4} maxLength={3000} placeholder={'{"source":"operator","competitor":"Competitor A","traffic_growth":"70%","verification":"unverified"}'} />
        </label>
        <p>Page scans compare title, headings and page length with prior scans. Search rankings, social engagement and backlink growth need connected providers. This workflow runs when requested; it is not a background schedule.</p>
      </>}
      {kind !== 'general' && <label key={kind}><input type="checkbox" required name="consent" />
        {kind === 'content_gap' ? 'I consent to sending these public pages and the brand context above to the configured AI provider for pattern analysis and an original draft. Competitor text is not published. An editor must review and publish manually.'
          : kind === 'seo_optimize' ? 'I consent to sending the target URL, selected Search Console values, operator-scored components, existing page details and brand facts to the configured Groq provider for an original proposal. No site is changed or published.'
            : kind === 'content_brief' ? 'Send this topic to Groq for a draft. Exclude sensitive information.'
              : kind === 'competitor_watch' ? 'I authorize an on-demand scan of these public competitor pages. No text is published.'
                : 'I authorize a check of the selected website (up to 20 pages).'}</label>}
      <button className="btn" disabled={busy}>Start workflow</button>
    </form>}
    {error && <p role="alert">{error}</p>}
    {(busy || loading) && <p role="status">Contacting the worker…</p>}
    {!loading && !error && !runs.length && <p>No workflows yet. Start one from Tools.</p>}
    {!!runs.length && <p>{runs.filter(run => run.status === 'needs_approval').length} awaiting approval · {runs.length} recent workflows</p>}
    {!!runs.length && <label>Recent workflows<select disabled={busy} value={detail?.id ?? selected} onChange={e => {
      setDetail(undefined); setSelected(e.target.value); setReply(''); setError('');
    }}>{runs.map(run => <option key={run.id} value={run.id}>{pretty(run.status)} · {run.text.slice(0, 90)}</option>)}</select></label>}
    {detail && <div key={detail.id} className="grid gap-4 min-w-0">
      {detail.queue && <p role="status">Worker queue: <strong>{pretty(detail.queue)}</strong>{detail.queue === 'leased' ? ' - a worker has claimed this request.' : ' - waiting for a worker.'}</p>}
      {detail.website && <p>Verified website: <a href={detail.website} target="_blank" rel="noreferrer">{detail.website}</a></p>}
      <h3>{labels[runs.find(r => r.id === detail.id)?.type ?? '']} · {pretty(detail.status)}</h3>
      {detail.tasks.map(t => <div key={t.key}>
        <strong>{t.title}</strong> · {pretty(t.status)} · Attempts {t.attempts}
        {canAct && t.status === 'waiting_human' && actionForm('complete', t.key, 'Evidence of completed work')}
        {canAct && t.kind === 'agent' && t.status === 'failed' &&
          <button className="btn btn-outline" disabled={busy} onClick={() => act({ action: 'retry', target: t.key })}>Retry step</button>}
      </div>)}
      {canAct && detail.questions.map(q => actionForm('answer', q.id, q.question, q.options))}
      <h3>Workflow deliverables</h3>
      {!detail.deliverables.length && <p>No recorded output yet.</p>}
      {detail.deliverables.map(d => <details key={d.id}>
        <summary>{d.title} · v{d.version}</summary>
        {(detail.owner || role === 'admin' || role === 'reviewer') && <a className="btn btn-outline" href={`/api/v1/workspace/${encodeURIComponent(workspace)}/requests/${encodeURIComponent(detail.id)}/deliverables/${encodeURIComponent(d.id)}/download`}>Download deliverable (JSON)</a>}
        {d.kind === 'seo_optimization' && record(d.content) ? <article className="grid gap-3">
          <p><strong>Target:</strong> <a href={String(record(d.content)?.target_url ?? '')} target="_blank" rel="noreferrer">{String(record(d.content)?.target_url ?? '')}</a></p>
          <p><strong>Primary query:</strong> {String(record(d.content)?.primary_query ?? '')}</p>
          <p><strong>Opportunity score:</strong> {String(record(record(d.content)?.gsc_evidence)?.opportunity_score && record(record(record(d.content)?.gsc_evidence)?.opportunity_score)?.score)}/100 · {String(record(record(d.content)?.gsc_evidence)?.verification ?? 'unverified')}</p>
          <p><strong>Meta title:</strong> {String(record(d.content)?.meta_title ?? '')}</p>
          <p><strong>Meta description:</strong> {String(record(d.content)?.meta_description ?? '')}</p>
          <p><strong>H1:</strong> {String(record(d.content)?.h1 ?? '')}</p>
          <p><strong>Answer-first introduction:</strong> {String(record(d.content)?.answer_first_intro ?? '')}</p>
          <p><strong>Unique value:</strong> {String(record(d.content)?.unique_value ?? '')}</p>
          {(['outline', 'visible_questions', 'fact_checks', 'schema_recommendations'] as const).map(key => {
            const items = stringItems(record(d.content)?.[key]);
            return items.length ? <section key={key}><h4>{pretty(key)}</h4><ul>{items.map(item => <li key={item}>{item}</li>)}</ul></section> : null;
          })}
          <details><summary>Search Console and scoring provenance</summary><pre className="whitespace-pre-wrap break-all">{JSON.stringify(record(d.content)?.gsc_evidence, null, 2)}</pre></details>
        </article> : d.kind === 'content_draft' && record(d.content) ? <article className="grid gap-3">
          <p><strong>Meta title:</strong> {String(record(d.content)?.meta_title ?? '')}</p>
          <p><strong>Meta description:</strong> {String(record(d.content)?.meta_description ?? '')}</p>
          <p><strong>Primary query:</strong> {String(record(d.content)?.primary_keyword ?? '')}</p>
          <p><strong>Brand value added:</strong> {String(record(d.content)?.brand_value_add ?? '')}</p>
          <p><strong>Originality screen:</strong> {String(record(record(d.content)?.originality_screen)?.status ?? 'not run')} · five-word phrase overlap {String(record(record(d.content)?.originality_screen)?.overlap ?? 'n/a')}</p>
          <h4>Original draft</h4><pre className="whitespace-pre-wrap break-words max-h-[60vh] overflow-auto">{String(record(d.content)?.article_markdown ?? '')}</pre>
          {(['outline', 'fact_checks', 'source_notes'] as const).map(key => {
            const items = stringItems(record(d.content)?.[key]);
            return items.length ? <section key={key}><h4>{pretty(key)}</h4><ul>{items.map(item => <li key={item}>{item}</li>)}</ul></section> : null;
          })}
        </article> : d.kind === 'opportunity_score' && record(d.content) ? <div className="grid gap-3">
          <p><strong>{pretty(String(record(d.content)?.decision ?? 'hold'))}</strong> · threshold {String(record(d.content)?.threshold)}/100</p>
          <p>{String(record(d.content)?.reason ?? '')}</p>
          <pre className="whitespace-pre-wrap break-all">{JSON.stringify(record(d.content)?.selected_score ?? record(d.content)?.weighted_score, null, 2)}</pre>
        </div> : d.kind === 'content_patterns' && record(d.content) ? <div className="grid gap-3">
          <p>{String(record(d.content)?.performance_evidence ?? 'No performance data supplied.')}</p>
          {(['recurring_topics', 'structure_patterns', 'unanswered_questions', 'content_gaps'] as const).map(key => {
            const items = stringItems(record(d.content)?.[key]);
            return items.length ? <section key={key}><h4>{pretty(key)}</h4><ul>{items.map(item => <li key={item}>{item}</li>)}</ul></section> : null;
          })}
          {record(record(d.content)?.opportunity_score) && <section>
            <h4>Opportunity score</h4>
            <p>{String(record(record(d.content)?.opportunity_score)?.status)} · {String(record(record(d.content)?.opportunity_score)?.available_components)}/{String(record(record(d.content)?.opportunity_score)?.required_components)} components available</p>
            {record(record(d.content)?.opportunity_score)?.score !== null && <p>Weighted score: {String(record(record(d.content)?.opportunity_score)?.score)} / 100</p>}
            <pre className="whitespace-pre-wrap break-all">{JSON.stringify(record(record(d.content)?.opportunity_score)?.components, null, 2)}</pre>
            <p>{String(record(record(d.content)?.opportunity_score)?.formula)}</p>
          </section>}
          {(Array.isArray(record(d.content)?.sources) ? record(d.content)?.sources as unknown[] : []).map((item, index) => {
            const source = record(item);
            return source ? <p key={index}><a href={String(source.url)} target="_blank" rel="noreferrer">{String(source.url)}</a> · {String(source.status)}{typeof source.word_count === 'number' ? ` · ${source.word_count} words` : ''}</p> : null;
          })}
        </div> : <pre className="whitespace-pre-wrap break-all max-h-96 overflow-auto">{typeof d.content === 'string' ? d.content : JSON.stringify(d.content, null, 2)}</pre>}
      </details>)}
      {detail.approvals.map(a => <div key={a.id}>
        <p>Decision · {a.status} · {a.risk} risk</p>
        {a.note && <p>{a.note}</p>}
        {a.status === 'pending' && (a.subject ? <>
          <h4>Proposed work</h4>
          {runs.find(r => r.id === detail.id)?.type === 'content_gap' && record(a.subject.draft) ? <>
            <p><strong>{String(record(a.subject.draft)?.title ?? 'Original content draft')}</strong></p>
            <p>Review the Original draft deliverable above, its source notes, fact checks and originality screen before deciding.</p>
          </> : <pre className="whitespace-pre-wrap break-all max-h-96 overflow-auto">{JSON.stringify(a.subject, null, 2)}</pre>}
          <p>After approval · {a.next_steps?.join(', ') || 'Continue workflow'}</p>
          <p>Approval releases the next step. External publication still requires a human.</p>
          <details><summary>Revision fingerprint</summary><code className="break-all">{a.hash}</code></details>
        </> : <p role="alert">Verified proposal unavailable. Refresh before deciding.</p>)}
        {role !== 'member' && a.status === 'pending' && a.subject && <form key={a.hash} className="key-form" onSubmit={event => {
          event.preventDefault();
          const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
          void act({
            action: 'decide', target: a.id, digest: a.hash, approval: submitter?.value === 'approve',
            value: String(new FormData(event.currentTarget).get('value'))
          });
        }}>
          <label><input type="checkbox" required /> I reviewed this proposal and its next step.</label>
          <label>Review note<input name="value" required pattern=".*\S.*" maxLength={2000} /></label>
          <button className="btn" value="approve" disabled={busy}>Approve reviewed version</button>
          <button className="btn btn-outline" value="reject" disabled={busy}>Reject</button>
        </form>}
        {a.status === 'approved' && runs.find(r => r.id === detail.id)?.type === 'seo_audit' && <button className="btn btn-outline" disabled={busy} onClick={() => void act({ action: 'export', target: a.id, digest: a.hash })}>Download approved implementation plan</button>}
      </div>)}
      <details><summary>Audit history</summary>{detail.events.map((ev, i) =>
        <p key={i}>{new Date(ev.ts * 1000).toLocaleString()} · {ev.type}</p>)}</details>
      {actionForm('ask', 'chat', 'Send a question and this workflow summary to Groq')}
      {reply && <p role="status" className="whitespace-pre-wrap">{reply}</p>}
      {canAct && !['completed', 'cancelled'].includes(detail.status) &&
        <button className="btn btn-outline" disabled={busy} onClick={() => {
          if (window.confirm('Cancel this workflow?')) void act({ action: 'cancel' });
        }}>Cancel workflow</button>}
    </div>}
  </section>;
}
