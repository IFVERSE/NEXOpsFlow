'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';

type Finding = { severity: string; title: string; evidence: string; fix: string };
type Scan = {
  status: string;
  steps: { id: string; label: string; status: string }[];
  result?: {
    origin: string;
    pages_scanned: number;
    robots_txt_available: boolean;
    sitemap_found: boolean;
    response_time_ms: number | null;
    response_time_p75_ms: number | null;
    core_web_vitals: string;
    findings: Finding[];
    pages: {
      url: string;
      status: number;
      response_time_ms: number | null;
      title: string;
      description: string;
      canonical: string;
      robots: string;
      headings: string[];
      heading_structure: { level: number; text: string }[];
      redirect_chain: [string, number][];
      final_url: string;
      structured_data_types: string[];
      javascript_may_be_required: boolean;
    }[];
    on_site_content_coverage?: { distinct_headings: number; limitation: string };
  };
  files?: { name: string; content_type: string }[];
  tools?: { id: string; status: string; reason: string; data?: Record<string, unknown> }[];
  selected_tools?: string[];
  error?: string;
};

const examples = ['Audit my site', 'Check speed', 'Fix my SEO files', 'Find content gaps'];
const toolsByIntent: Record<string, string[]> = {
  'Audit my site': ['audit', 'speed', 'seo_files', 'ai_access'],
  'Check speed': ['speed'],
  'Fix my SEO files': ['seo_files'],
  'Find content gaps': ['content_gap'],
};
const retryDelays = [1_500, 3_000, 6_000, 9_000];

function wait(milliseconds: number) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

export function PublicScan({ defaultUrl }: { defaultUrl: string }) {
  const [url, setUrl] = useState(defaultUrl);
  const [intent, setIntent] = useState(examples[0]);
  const [requestText, setRequestText] = useState('');
  const [token, setToken] = useState('');
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async (scanToken: string) => {
    try {
      const response = await fetch(`/api/public/v1/scans/${encodeURIComponent(scanToken)}`, { cache: 'no-store' });
      const body = await response.json();
      if (response.ok) {
        setError('');
        setScan(body);
      } else {
        setError(body.error || body.detail || 'Could not read scan status.');
      }
      if (body.status === 'succeeded' || body.status === 'failed') setBusy(false);
    } catch {
      setError('The scan engine is waking up. Checking again shortly.');
    }
  }, []);

  useEffect(() => {
    if (!token || !busy) return;
    let live = true;
    const source = new EventSource(`/api/public/v1/scans/${encodeURIComponent(token)}/events`);
    source.addEventListener('progress', (event) => {
      try {
        const update = JSON.parse((event as MessageEvent).data) as Pick<Scan, 'status' | 'steps'>;
        if (!live) return;
        setError('');
        setScan((current) => ({ ...(current ?? { status: update.status, steps: [] }), ...update }));
        if (update.status === 'succeeded' || update.status === 'failed') {
          setBusy(false);
          source.close();
          void refresh(token);
        }
      } catch {
        // Polling remains the source of truth if a progress frame is malformed.
      }
    });
    const interval = window.setInterval(() => void refresh(token), 2_600);
    void refresh(token);
    return () => {
      live = false;
      source.close();
      window.clearInterval(interval);
    };
  }, [busy, refresh, token]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    setStarting(true);
    setScan({ status: 'starting', steps: [{ id: 'starting', label: 'Starting the scan engine', status: 'running' }] });
    const requestId = crypto.randomUUID();
    const payload = JSON.stringify({ url, request_id: requestId,
      intent: requestText.trim() ? 'Custom request' : intent,
      request_text: requestText.trim() || intent,
      tool_ids: requestText.trim() ? undefined : toolsByIntent[intent] ?? ['audit'] });
    try {
      let response: Response | undefined;
      let lastError: unknown;
      for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
        try {
          response = await fetch('/api/public/v1/scans', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
            cache: 'no-store',
            signal: AbortSignal.timeout(12_000),
          });
          if (response.ok || response.status < 500 || attempt === retryDelays.length) break;
          lastError = new Error('The scan engine is starting. Retrying automatically.');
        } catch (reason) {
          lastError = reason;
          if (attempt === retryDelays.length) throw reason;
        }
        setStarting(true);
        setScan({ status: 'starting', steps: [{ id: 'starting', label: 'Starting engine; retrying the same scan request', status: 'running' }] });
        await wait(retryDelays[attempt]);
      }
      if (!response) throw lastError ?? new Error('The scan engine is unavailable. Try again shortly.');
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || body.detail || 'Scan request failed.');
      setStarting(false);
      setError('');
      setToken(body.token);
      setScan({ status: body.status, steps: [{ id: 'queued', label: body.cached ? 'Loaded a recent recorded scan' : 'Scan request accepted', status: 'running' }] });
      if (body.status === 'succeeded' || body.status === 'failed') {
        setBusy(false);
        await refresh(body.token);
      }
    } catch (reason) {
      setBusy(false);
      setStarting(false);
      setError(reason instanceof Error ? reason.message : 'The scan engine is waking up. Try again shortly.');
    }
  }

  return <section className="public-scan" aria-labelledby="public-scan-title">
    <div className="public-scan-heading">
      <p className="public-eyebrow"><span />One smart tool</p>
      <h2 id="public-scan-title">What should the agent check?</h2>
      <p>Scan a public website. Get measured findings and files to review. No account needed.</p>
    </div>
    <form onSubmit={submit} className="public-scan-form">
      <label htmlFor="public-scan-url">Website to check</label>
      <div className="public-scan-input-row">
        <input id="public-scan-url" type="text" inputMode="url" value={url} maxLength={2048} required
          onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com" aria-describedby="public-scan-help" />
        <button className="public-primary" type="submit" disabled={busy}>
          {busy ? (starting ? 'Starting engine…' : 'Working…') : 'Run scan'} <span aria-hidden="true">→</span>
        </button>
      </div>
      <label htmlFor="public-scan-request" className="public-scan-request-label">What should I check? (optional)</label>
      <textarea id="public-scan-request" value={requestText} maxLength={2000}
        onChange={(event) => setRequestText(event.target.value)} placeholder="Describe a task, or choose one of the tools below" />
      <p id="public-scan-help" className="public-scan-help">Read-only · up to 10 pages · public pages only · results expire after 24 hours</p>
      <div className="public-scan-examples" aria-label="Example requests">
        {examples.map((example) => <button type="button" key={example} aria-pressed={intent === example}
          onClick={() => { setIntent(example); setRequestText(''); }}>{example}</button>)}
      </div>
    </form>
    {error && <p className="public-scan-error" role="alert">{error}</p>}
    {scan && <section className="public-scan-results" aria-live="polite" aria-busy={busy}>
      <div className="public-scan-result-head"><h3>{starting ? 'Starting engine' : busy ? 'The agent is working' : scan.status === 'succeeded' ? 'Scan results' : scan.status === 'failed' ? 'Scan stopped' : 'Scan queued'}</h3>
        <span className={`public-scan-state state-${scan.status}`}>{scan.status}</span></div>
      {starting && <p className="public-scan-waking" role="status">The free scan engine may be waking up. This request retries automatically.</p>}
      {busy && !starting && <p className="public-scan-waking" role="status">The scan is running. Recorded progress will appear here.</p>}
      <ol className="public-scan-steps">{scan.steps?.map((step) => <li key={`${step.id}-${step.label}`} className={`step-${step.status}`}><span aria-hidden="true">{step.status === 'succeeded' ? '✓' : step.status === 'running' ? '◌' : '·'}</span>{step.label}</li>)}</ol>
      {scan.tools?.length ? <details className="public-scan-detail"><summary>Tool runs ({scan.tools.length})</summary>
        <ul>{scan.tools.map((tool) => <li key={tool.id}><strong>{tool.id.replaceAll('_', ' ')}</strong> · {tool.status}<p>{tool.reason}</p></li>)}</ul>
      </details> : null}
      {scan.error && <p role="alert">{scan.error}</p>}
      {scan.result && <>
        <div className="public-scan-summary"><strong>{scan.result.pages_scanned} pages checked</strong>
          <span>{scan.result.origin}</span><span>{scan.result.response_time_ms === null ? 'Response time unavailable' : `Entry response: ${scan.result.response_time_ms} ms`}</span>
          <span>Core Web Vitals: {scan.result.core_web_vitals}</span></div>
        <details className="public-scan-detail" open><summary>Top issues ({scan.result.findings.length})</summary>
          {scan.result.findings.length ? <ul>{scan.result.findings.slice(0, 8).map((finding, i) => <li key={`${finding.title}-${i}`}>
            <strong>{finding.title}</strong><span className={`severity-${finding.severity}`}>{finding.severity}</span>
            <code>{finding.evidence}</code><p>{finding.fix}</p></li>)}</ul> : <p>No issues were recorded by these checks.</p>}
        </details>
        <details className="public-scan-detail"><summary>Generated files ({scan.files?.length ?? 0})</summary>
          <ul className="public-scan-downloads">{scan.files?.map((file) => <li key={file.name}><span>{file.name}</span>
            <a href={`/api/public/v1/scans/${encodeURIComponent(token)}/files/${encodeURIComponent(file.name)}`} download>Download</a></li>)}</ul>
          <p>Generated from this scan for review. NEXOpsFlow has not changed the website.</p>
        </details>
        <details className="public-scan-detail"><summary>Next actions</summary><ul>
          <li>Review canonical suggestions and choose one preferred hostname.</li>
          <li>Keep intended robots.txt exclusions, including private or dashboard routes.</li>
          <li>Check changes on your site before publishing generated files.</li>
        </ul></details>
        <details className="public-scan-detail"><summary>Pages and evidence ({scan.result.pages.length})</summary>
          <ul>{scan.result.pages.map((page) => <li key={page.url}>
            <strong>{page.url}</strong><code>HTTP {page.status} · {page.response_time_ms ?? 'n/a'} ms</code>
            <p>{page.title || 'No title'} · canonical: {page.canonical || 'missing'}</p>
            <p>Robots: {page.robots || 'not specified'} · headings: {page.headings.join(' / ') || 'none'}</p>
            {page.javascript_may_be_required && <p>JavaScript may be required; rendering is not included in this free scan.</p>}
          </li>)}</ul>
          {scan.result.on_site_content_coverage && <p>On-site heading coverage: {scan.result.on_site_content_coverage.distinct_headings} distinct headings. {scan.result.on_site_content_coverage.limitation}</p>}
        </details>
        <p className="public-scan-signin">Want to save and monitor progress? <a href="/sign-up">Create an account</a>.</p>
      </>}
    </section>}
  </section>;
}
