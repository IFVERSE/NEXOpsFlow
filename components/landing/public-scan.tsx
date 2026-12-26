'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';

type Finding = { severity: string; title: string; evidence: string; fix: string };
type FixProposal = { id: string; code: string; target: string; before: string; after: string; reason: string; default_selected: boolean };
type WorkflowStep = 'request' | 'scan' | 'findings' | 'recommendations' | 'approve' | 'deliver';
const workflowSteps: WorkflowStep[] = ['request', 'scan', 'findings', 'recommendations', 'approve', 'deliver'];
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
  workflow_step?: WorkflowStep;
  approved_fixes?: FixProposal[];
  package_sha256?: string | null;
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
  const [competitorUrls, setCompetitorUrls] = useState('');
  const [skipCompetitors, setSkipCompetitors] = useState(false);
  const [token, setToken] = useState('');
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [workflowStep, setWorkflowStep] = useState<WorkflowStep>('request');
  const [selectedFixes, setSelectedFixes] = useState<string[]>([]);
  const [approving, setApproving] = useState(false);

  const proposedFixes = useMemo(() => (scan?.tools?.find((tool) => tool.id === 'seo_files')?.data?.proposed_fixes as FixProposal[] | undefined) ?? [], [scan?.tools]);

  const refresh = useCallback(async (scanToken: string) => {
    try {
      const response = await fetch(`/api/public/v1/scans/${encodeURIComponent(scanToken)}`, { cache: 'no-store' });
      const body = await response.json();
      if (response.ok) {
        setError('');
        setScan(body);
        if (body.status === 'queued' || body.status === 'running') setBusy(true);
        if (body.status === 'succeeded' || body.status === 'failed') {
          setWorkflowStep((current) => current === 'scan' ? 'findings' : current);
        }
      } else {
        setError(body.error || body.detail || 'Could not read scan status.');
      }
      if (body.status === 'succeeded' || body.status === 'failed') setBusy(false);
    } catch {
      setError('The scan engine is waking up. Checking again shortly.');
    }
  }, []);

  useEffect(() => {
    const savedToken = window.sessionStorage.getItem('nexops-public-scan-token');
    const savedStep = window.sessionStorage.getItem('nexops-public-scan-step') as WorkflowStep | null;
    if (savedToken) {
      setToken(savedToken);
      if (savedStep && workflowSteps.includes(savedStep)) setWorkflowStep(savedStep);
      void refresh(savedToken);
    }
    const savedFixes = window.sessionStorage.getItem('nexops-public-scan-fixes');
    if (savedFixes) {
      try { setSelectedFixes(JSON.parse(savedFixes) as string[]); } catch { window.sessionStorage.removeItem('nexops-public-scan-fixes'); }
    }
  }, [refresh]);

  useEffect(() => {
    if (token) window.sessionStorage.setItem('nexops-public-scan-token', token);
  }, [token]);
  useEffect(() => {
    window.sessionStorage.setItem('nexops-public-scan-step', workflowStep);
  }, [workflowStep]);
  useEffect(() => {
    window.sessionStorage.setItem('nexops-public-scan-fixes', JSON.stringify(selectedFixes));
  }, [selectedFixes]);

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
    setToken('');
    window.sessionStorage.removeItem('nexops-public-scan-token');
    setSelectedFixes([]);
    setBusy(true);
    setStarting(true);
    setWorkflowStep('scan');
    setScan({ status: 'starting', steps: [{ id: 'starting', label: 'Starting the scan engine', status: 'running' }] });
    const requestId = crypto.randomUUID();
    const payload = JSON.stringify({ url, request_id: requestId,
      intent: requestText.trim() ? 'Custom request' : intent,
      request_text: requestText.trim() || intent,
      tool_ids: requestText.trim() ? undefined : toolsByIntent[intent] ?? ['audit'],
      competitor_urls: competitorUrls.split(/[\s,]+/).map((item) => item.trim()).filter(Boolean),
      skip_competitors: skipCompetitors });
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
      window.sessionStorage.setItem('nexops-public-scan-token', body.token);
      setWorkflowStep(body.status === 'queued' || body.status === 'running' ? 'scan' : 'findings');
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

  async function approveFixes() {
    setApproving(true);
    setError('');
    try {
      const response = await fetch(`/api/public/v1/scans/${encodeURIComponent(token)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fix_ids: selectedFixes }), cache: 'no-store',
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || body.error || 'Could not approve these fixes.');
      setScan((current) => current ? { ...current, approved_fixes: body.approved_fixes, package_sha256: body.sha256 } : current);
      setWorkflowStep('deliver');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not approve these fixes.');
    } finally {
      setApproving(false);
    }
  }

  function goBack() {
    if (workflowStep === 'findings' || workflowStep === 'scan') {
      setWorkflowStep('request');
      return;
    }
    const index = workflowSteps.indexOf(workflowStep);
    if (index > 0) setWorkflowStep(workflowSteps[index - 1]);
  }

  return <section className="public-scan" aria-labelledby="public-scan-title">
    <div className="public-scan-heading">
      <p className="public-eyebrow"><span />One smart tool</p>
      <h2 id="public-scan-title">What should the agent check?</h2>
      <p>Scan a public website. Get measured findings and files to review. No account needed.</p>
    </div>
    <nav className="public-scan-workflow" aria-label="Scan workflow">
      <ol>{workflowSteps.map((step, index) => <li key={step} aria-current={step === workflowStep ? 'step' : undefined} className={step === workflowStep ? 'current' : workflowSteps.indexOf(workflowStep) > index ? 'complete' : ''}>
        <span aria-hidden="true">{index + 1}</span><span>{step === 'scan' ? 'Scan' : step[0].toUpperCase() + step.slice(1)}</span>
      </li>)}</ol>
    </nav>
    {(workflowStep === 'request' || (workflowStep === 'scan' && !token)) && <form onSubmit={submit} className="public-scan-form">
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
      {intent === 'Find content gaps' && !requestText.trim() && <div className="public-scan-missing-input">
        <label htmlFor="public-scan-competitors">Competitor article URLs (3–5, optional)</label>
        <textarea id="public-scan-competitors" value={competitorUrls} maxLength={4096}
          onChange={(event) => setCompetitorUrls(event.target.value)} placeholder="https://example.com/article" />
        <label className="public-scan-skip"><input type="checkbox" checked={skipCompetitors}
          onChange={(event) => setSkipCompetitors(event.target.checked)} /> Skip competitor comparison and report on-site coverage only</label>
      </div>}
    </form>}
    {error && <p className="public-scan-error" role="alert">{error}</p>}
    {scan && workflowStep !== 'request' && <section className="public-scan-results" aria-live="polite" aria-busy={busy}>
      <div className="public-scan-result-head"><h3>{starting ? 'Starting engine' : busy ? 'The agent is working' : scan.status === 'succeeded' ? 'Scan results' : scan.status === 'failed' ? 'Scan stopped' : 'Scan queued'}</h3>
        <span className={`public-scan-state state-${scan.status}`}>{scan.status}</span></div>
      {starting && <p className="public-scan-waking" role="status">The free scan engine may be waking up. This request retries automatically.</p>}
      {busy && !starting && <p className="public-scan-waking" role="status">The scan is running. Recorded progress will appear here.</p>}
      {workflowStep === 'scan' && <button type="button" className="public-secondary" onClick={goBack}>Back to request</button>}
      <ol className="public-scan-steps">{scan.steps?.map((step) => <li key={`${step.id}-${step.label}`} className={`step-${step.status}`}><span aria-hidden="true">{step.status === 'succeeded' ? '✓' : step.status === 'running' ? '◌' : '·'}</span>{step.label}</li>)}</ol>
      {scan.tools?.length ? <details className="public-scan-detail"><summary>Tool runs ({scan.tools.length})</summary>
        <ul>{scan.tools.map((tool) => <li key={tool.id}><strong>{tool.id.replaceAll('_', ' ')}</strong> · {tool.status}<p>{tool.reason}</p></li>)}</ul>
      </details> : null}
      {scan.error && <p role="alert">{scan.error}</p>}
      {scan.result && workflowStep === 'findings' && <>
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
      {scan.result && workflowStep === 'recommendations' && <div className="public-scan-workflow-panel">
        <h3>Recommendations</h3>
        <p>Review the fixes drafted from this scan. Nothing is applied to the website.</p>
        <ul>{(scan.result.findings ?? []).slice(0, 10).map((finding, index) => <li key={`${finding.title}-${index}`}>
          <strong>{finding.title}</strong><p>{finding.fix}</p><code>{finding.evidence}</code>
        </li>)}</ul>
        {scan.tools?.filter((tool) => tool.status !== 'succeeded').map((tool) => <p key={tool.id} role="status"><strong>{tool.id.replaceAll('_', ' ')}: {tool.status}.</strong> {tool.reason}</p>)}
      </div>}
      {workflowStep === 'approve' && <div className="public-scan-workflow-panel">
        <h3>Approve fixes</h3>
        <p>Select the proposed changes to include in your package. Review each before and after value.</p>
        {proposedFixes.length ? <ul className="public-scan-fix-list">{proposedFixes.map((fix) => <li key={fix.id}>
          <label><input type="checkbox" checked={selectedFixes.includes(fix.id)} onChange={(event) => setSelectedFixes((current) => event.target.checked ? [...current, fix.id] : current.filter((id) => id !== fix.id))} />
            <strong>{fix.code.replaceAll('_', ' ')}</strong> — {fix.target}</label>
          <p>{fix.reason}</p><div className="public-scan-before-after"><div><strong>Before</strong><code>{fix.before}</code></div><div><strong>After</strong><code>{fix.after}</code></div></div>
        </li>)}</ul> : <p>This scan did not produce automatic fix proposals. You can still approve an empty package with the measured report.</p>}
      </div>}
      {workflowStep === 'deliver' && <div className="public-scan-workflow-panel">
        <h3>Package ready</h3>
        <p>{scan.approved_fixes?.length ?? 0} approved fixes are included. The SHA-256 digest was recorded by the scan service.</p>
        {scan.package_sha256 && <code className="public-scan-digest">SHA-256: {scan.package_sha256}</code>}
        {scan.files?.some((file) => file.name === 'approved-fixes.json') && <a className="public-primary public-download-package"
          href={`/api/public/v1/scans/${encodeURIComponent(token)}/files/approved-fixes.json`} download>Download approved fixes</a>}
      </div>}
      {!busy && scan.status === 'failed' && <div className="public-scan-workflow-actions">
        <button type="button" className="public-secondary" onClick={() => setWorkflowStep('request')}>Back and retry</button>
      </div>}
      {!busy && scan.status === 'succeeded' && workflowStep !== 'scan' && <div className="public-scan-workflow-actions">
        <button type="button" className="public-secondary" onClick={goBack}>Back</button>
        {workflowStep === 'findings' && <button type="button" className="public-primary" onClick={() => setWorkflowStep('recommendations')}>Continue to recommendations</button>}
        {workflowStep === 'recommendations' && <button type="button" className="public-primary" onClick={() => setWorkflowStep('approve')}>Review and approve fixes</button>}
        {workflowStep === 'approve' && <button type="button" className="public-primary" onClick={() => void approveFixes()} disabled={approving}>{approving ? 'Preparing package…' : `Approve ${selectedFixes.length} fixes`}</button>}
        {workflowStep === 'deliver' && <button type="button" className="public-secondary" onClick={() => { setWorkflowStep('request'); setToken(''); setScan(null); setSelectedFixes([]); window.sessionStorage.removeItem('nexops-public-scan-token'); }}>Start another scan</button>}
      </div>}
    </section>}
  </section>;
}
