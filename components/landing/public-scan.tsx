'use client';

import Script from 'next/script';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';

type Scan = { status: string; steps: { id: string; label: string; status: string }[]; result?: {
  origin: string; pages_scanned: number; robots_txt_available: boolean; sitemap_found: boolean;
  response_time_ms: number | null; response_time_p75_ms: number | null; core_web_vitals: string;
  findings: { severity: string; title: string; evidence: string; fix: string }[];
  pages: { url: string; status: number; response_time_ms: number | null; title: string; description: string;
    canonical: string; robots: string; headings: string[]; heading_structure: { level: number; text: string }[];
    redirect_chain: [string, number][]; final_url: string; structured_data_types: string[];
    javascript_may_be_required: boolean }[]; on_site_content_coverage?: { distinct_headings: number; limitation: string };
}; files?: { name: string; content_type: string }[]; error?: string };

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, options: Record<string, unknown>) => string; reset: (id?: string) => void };
  }
}

const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const examples = ['Audit my site', 'Check speed', 'Fix my SEO files', 'Find content gaps'];

async function solveProof(challenge: string, bits: number): Promise<number> {
  const encoder = new TextEncoder();
  for (let nonce = 0; nonce < 2 ** 31; nonce++) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(`${challenge}:${nonce}`)));
    const wholeBytes = Math.floor(bits / 8);
    const remainingBits = bits % 8;
    let valid = digest.slice(0, wholeBytes).every((byte) => byte === 0);
    if (valid && remainingBits) valid = (digest[wholeBytes] >> (8 - remainingBits)) === 0;
    if (valid) return nonce;
    if ((nonce & 255) === 255) await new Promise((resolve) => window.setTimeout(resolve, 0));
  }
  throw new Error('Could not complete the security check. Try again.');
}

export function PublicScan({ defaultUrl }: { defaultUrl: string }) {
  const [url, setUrl] = useState(defaultUrl);
  const [intent, setIntent] = useState(examples[0]);
  const [captcha, setCaptcha] = useState('');
  const [ready, setReady] = useState(false);
  const [securityMode, setSecurityMode] = useState<'checking' | 'turnstile' | 'proof-of-work'>('checking');
  const [powChallenge, setPowChallenge] = useState('');
  const [powDifficulty, setPowDifficulty] = useState(0);
  const [scriptReady, setScriptReady] = useState(false);
  const [token, setToken] = useState('');
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);

  const renderWidget = useCallback(() => {
    if (securityMode !== 'turnstile' || !siteKey || !window.turnstile || !widget.current || widgetId.current) return;
    widgetId.current = window.turnstile.render(widget.current, {
      sitekey: siteKey,
      callback: (value: string) => setCaptcha(value),
      'expired-callback': () => setCaptcha(''),
      'error-callback': () => setError('The security check did not load. Refresh and try again.'),
      theme: 'auto',
    });
    setReady(true);
  }, [securityMode]);

  useEffect(() => { if (scriptReady) renderWidget(); }, [renderWidget, scriptReady]);

  const refreshChallenge = useCallback(async () => {
    try {
      const response = await fetch('/api/public/v1/scans/challenge', { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok || !['proof-of-work', 'turnstile'].includes(body.mode)) throw new Error(body.error || 'Scan protection is not available.');
      setSecurityMode(body.mode);
      if (body.mode === 'proof-of-work') {
        setPowChallenge(body.challenge);
        setPowDifficulty(body.difficulty_bits);
      } else if (!siteKey) {
        throw new Error('The scan service is waiting for its free Turnstile site key.');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Scan protection is waking up.');
    }
  }, []);

  useEffect(() => { void refreshChallenge(); }, [refreshChallenge]);

  const refresh = useCallback(async (scanToken: string) => {
    try {
      const response = await fetch(`/api/public/v1/scans/${encodeURIComponent(scanToken)}`, { cache: 'no-store' });
      const body = await response.json();
      if (response.ok) setScan(body);
      else setError(body.error || body.detail || 'Could not read scan status.');
      if (body.status === 'succeeded' || body.status === 'failed') setBusy(false);
    } catch {
      setError('The engine is waking up. Checking again shortly.');
    }
  }, []);

  useEffect(() => {
    if (!token || !busy) return;
    const source = new EventSource(`/api/public/v1/scans/${encodeURIComponent(token)}/events`);
    source.addEventListener('progress', (event) => {
      try {
        const update = JSON.parse((event as MessageEvent).data) as Pick<Scan, 'status' | 'steps'>;
        setScan((current) => ({ ...(current ?? { status: update.status, steps: [] }), ...update }));
        if (update.status === 'succeeded' || update.status === 'failed') { setBusy(false); source.close(); void refresh(token); }
      } catch { /* Polling keeps the real status available if an SSE frame is malformed. */ }
    });
    const interval = window.setInterval(() => void refresh(token), 2600);
    void refresh(token);
    return () => { source.close(); window.clearInterval(interval); };
  }, [busy, refresh, token]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (securityMode === 'turnstile' && !captcha) { setError('Complete the security check to start a public scan.'); return; }
    if (securityMode === 'proof-of-work' && !powChallenge) { setError('The scan security check is not ready yet. Try again shortly.'); return; }
    if (securityMode === 'checking') { setError('The scan security check is not ready yet. Try again shortly.'); return; }
    setBusy(true);
    setScan({ status: 'queued', steps: [{ id: 'queued', label: 'Sending a read-only scan request', status: 'running' }] });
    try {
      const powNonce = securityMode === 'proof-of-work' ? await solveProof(powChallenge, powDifficulty) : undefined;
      const requestId = crypto.randomUUID().replaceAll('-', '');
      const payload = JSON.stringify({ url, request_id: requestId,
        ...(securityMode === 'turnstile' ? { turnstile_token: captcha } : { pow_challenge: powChallenge, pow_nonce: powNonce }), intent });
      let body: { token: string; status: string; cached?: boolean } | undefined;
      let lastError = 'The free scan engine is waking up.';
      // Render free services can sleep. Retry only transient worker failures; the
      // stable request ID makes each retry idempotent at FastAPI.
      for (let attempt = 0; attempt < (securityMode === 'proof-of-work' ? 8 : 1); attempt++) {
        let response: Response | undefined;
        try {
          response = await fetch('/api/public/v1/scans', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload });
        } catch {
          lastError = 'The free scan engine is waking up.';
        }
        if (response) {
          const result = await response.json().catch(() => ({})) as { token?: string; status?: string; cached?: boolean; error?: string; detail?: string };
          if (response.ok && result.token && result.status) {
            body = { token: result.token, status: result.status, cached: result.cached };
            break;
          }
          lastError = result.error || result.detail || 'Scan request failed.';
          if (response.status !== 503 || securityMode !== 'proof-of-work') throw new Error(lastError);
        }
        if (attempt === 7 || securityMode !== 'proof-of-work') throw new Error(lastError);
        setScan({ status: 'queued', steps: [{ id: 'waking', label: 'Waking the free scan worker; retrying your request automatically', status: 'running' }] });
        await new Promise((resolve) => window.setTimeout(resolve, 5000));
      }
      if (!body) throw new Error(lastError);
      setToken(body.token);
      setCaptcha('');
      window.turnstile?.reset(widgetId.current ?? undefined);
      setPowChallenge('');
      void refreshChallenge();
      if (body.status === 'succeeded') { setBusy(false); await refresh(body.token); }
    } catch (reason) {
      setBusy(false);
      setError(reason instanceof Error ? reason.message : 'The scan engine is waking up. Try again shortly.');
    }
  }

  return <section className="public-scan" aria-labelledby="public-scan-title">
    {siteKey && securityMode === 'turnstile' && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" onReady={() => setScriptReady(true)} />}
    <div className="public-scan-heading">
      <p className="public-eyebrow"><span />One smart tool</p>
      <h2 id="public-scan-title">What should the agent check?</h2>
      <p>Scan a public website. Get measured findings and files to review. No account needed.</p>
    </div>
    <form onSubmit={submit} className="public-scan-form">
      <label htmlFor="public-scan-url">Enter a website or tell me what you need</label>
      <div className="public-scan-input-row">
        <input id="public-scan-url" type="text" inputMode="url" value={url} maxLength={2048} required
          onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com" aria-describedby="public-scan-help" />
        <button className="public-primary" type="submit" disabled={busy || (securityMode === 'turnstile' ? !ready || !captcha : securityMode !== 'proof-of-work' || !powChallenge)}>
          {busy ? 'Workingâ€¦' : 'Run scan'} <span aria-hidden="true">â†’</span>
        </button>
      </div>
      <p id="public-scan-help" className="public-scan-help">Read-only Â· up to 10 pages Â· public pages only Â· results expire after 24 hours</p>
      <div className="public-scan-examples" aria-label="Example requests">
        {examples.map((example) => <button type="button" key={example} aria-pressed={intent === example}
          onClick={() => setIntent(example)}>{example}</button>)}
      </div>
      <div className="public-scan-security">
        {securityMode === 'turnstile' && siteKey ? <><div ref={widget} /><span>{ready ? 'Protected by Cloudflare Turnstile' : 'Loading security check'}</span></>
          : securityMode === 'turnstile' ? <p>The free Turnstile keys on the frontend and scan service need to match.</p>
            : <p>{powChallenge ? 'Protected by a local request check. No CAPTCHA account or key is needed.' : 'Preparing the free request security check.'}</p>}
      </div>
    </form>
    {error && <p className="public-scan-error" role="alert">{error}</p>}
    {scan && <section className="public-scan-results" aria-live="polite" aria-busy={busy}>
      <div className="public-scan-result-head"><h3>{busy ? 'The agent is working' : scan.status === 'succeeded' ? 'Scan results' : scan.status === 'failed' ? 'Scan stopped' : 'Scan queued'}</h3>
        <span className={`public-scan-state state-${scan.status}`}>{scan.status}</span></div>
      {busy && <p className="public-scan-waking">Waking the free scan engine can take about a minute.</p>}
      <ol className="public-scan-steps">{scan.steps?.map((step) => <li key={`${step.id}-${step.label}`} className={`step-${step.status}`}><span aria-hidden="true">{step.status === 'succeeded' ? 'âœ“' : step.status === 'running' ? 'â—Œ' : 'Â·'}</span>{step.label}</li>)}</ol>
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
            <strong>{page.url}</strong><code>HTTP {page.status} Â· {page.response_time_ms ?? 'n/a'} ms</code>
            <p>{page.title || 'No title'} Â· canonical: {page.canonical || 'missing'}</p>
            <p>Robots: {page.robots || 'not specified'} Â· headings: {page.headings.join(' / ') || 'none'}</p>
            {page.javascript_may_be_required && <p>JavaScript may be required; rendering is off on this free worker.</p>}
          </li>)}</ul>
          {scan.result.on_site_content_coverage && <p>On-site heading coverage: {scan.result.on_site_content_coverage.distinct_headings} distinct headings. {scan.result.on_site_content_coverage.limitation}</p>}
        </details>
        <p className="public-scan-signin">Want to save scans and monitor a verified site? <a href="/sign-in">Sign in</a>.</p>
      </>}
    </section>}
  </section>;
}
