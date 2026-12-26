'use client';

import Script from 'next/script';
import { FormEvent, useRef, useState } from 'react';
import { compareScans, toCsv, type Row, type ScanResult } from '@/lib/compare-scans';
import { solveProof } from './solve-proof';

const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
type Scan = { result: ScanResult; createdAt: string };
type Report = { a: Scan; b: Scan; rows: Row[]; comparedAt: string };
type TurnstileWindow = Window & { turnstile?: {
  render: (element: HTMLElement, options: { sitekey: string; callback: (token: string) => void }) => string;
  reset: (widgetId: string) => void;
} };

async function json(url: string, init?: RequestInit) {
  // The free worker sleeps, so retry transient failures with the same request.
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, { cache: 'no-store', ...init }).catch(() => undefined);
    const body = await response?.json().catch(() => ({}));
    if (response?.ok) return body;
    if (attempt >= 11 || (response && response.status !== 503)) {
      throw new Error(body?.error || body?.detail || 'The scan service is unavailable. Try again shortly.');
    }
    await wait(5000);
  }
}

export function CompareScans() {
  const [yours, setYours] = useState('');
  const [theirs, setTheirs] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const widget = useRef<HTMLDivElement>(null);
  const captcha = useRef('');
  const widgetId = useRef<string | null>(null);

  async function turnstileToken() {
    if (!siteKey) throw new Error('The security check is not configured.');
    for (let i = 0; i < 240; i++) {
      const turnstile = (window as TurnstileWindow).turnstile;
      if (turnstile && widget.current && !widgetId.current) {
        widgetId.current = turnstile.render(widget.current, { sitekey: siteKey, callback: (v: string) => { captcha.current = v; } });
      }
      if (captcha.current) {
        const token = captcha.current;
        captcha.current = '';
        return token;
      }
      await wait(500);
    }
    throw new Error('Complete the security check, then try again.');
  }

  async function scan(url: string, name: string): Promise<Scan> {
    setStatus(`Starting the scan of ${name}. A sleeping worker can take about a minute.`);
    const check = await json('/api/public/v1/scans/challenge');
    const proof = check.mode === 'turnstile'
      ? { turnstile_token: await turnstileToken() }
      : { pow_challenge: check.challenge, pow_nonce: await solveProof(check.challenge, check.difficulty_bits) };
    const { token } = await json('/api/public/v1/scans', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, request_id: crypto.randomUUID().replaceAll('-', ''), intent: 'Audit my site', ...proof }) });
    if (widgetId.current) (window as TurnstileWindow).turnstile?.reset(widgetId.current);
    for (let i = 0; i < 100; i++) {
      const body = await json(`/api/public/v1/scans/${encodeURIComponent(token)}`);
      if (body.status === 'succeeded') {
        if (!body.result || typeof body.created_at !== 'string' || Number.isNaN(Date.parse(body.created_at))) {
          throw new Error(`${name}: the scan did not include a valid source timestamp.`);
        }
        return { result: body.result, createdAt: body.created_at };
      }
      if (body.status === 'failed') throw new Error(`${name}: ${body.error || 'the scan failed.'}`);
      setStatus(`Scanning ${name}…`);
      await wait(2600);
    }
    throw new Error(`The scan of ${name} is taking too long. Try again shortly.`);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setReport(null);
    try {
      const a = await scan(yours, 'your site');
      const b = await scan(theirs, 'the competitor');
      setReport({ a, b, rows: compareScans(a.result, b.result), comparedAt: new Date().toISOString() });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The comparison failed.');
    }
    setBusy(false); setStatus('');
  }

  function download(name: string, type: string, text: string) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type }));
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const fixes = report?.rows.filter((row) => row.behind) ?? [];
  return <>
    {siteKey && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" />}
    <h1>Compare your website with a competitor</h1>
    <p>Up to 10 public pages per site. One comparison uses two of your scans for the hour.</p>
    <form onSubmit={submit}>
      <label htmlFor="yours">Your website</label>
      <input id="yours" value={yours} onChange={(e) => setYours(e.target.value)} placeholder="https://example.com" maxLength={2048} required />
      <label htmlFor="theirs">Competitor website</label>
      <input id="theirs" value={theirs} onChange={(e) => setTheirs(e.target.value)} placeholder="https://example.org" maxLength={2048} required />
      <div ref={widget} />
      <button type="submit" disabled={busy}>{busy ? 'Comparing…' : 'Compare websites'}</button>
    </form>
    <p role="status">{status}</p>
    {error && <p role="alert">{error}</p>}
    {report && <section>
      <h2>Results</h2>
      <p>You: {report.a.result.origin} ({report.a.result.pages_scanned} pages), scanned {new Date(report.a.createdAt).toLocaleString()}.
        Competitor: {report.b.result.origin} ({report.b.result.pages_scanned} pages), scanned {new Date(report.b.createdAt).toLocaleString()}.
        Compared {new Date(report.comparedAt).toLocaleString()}.</p>
      <div className="table-wrap"><table>
        <thead><tr><th>Check</th><th>You</th><th>Competitor</th></tr></thead>
        <tbody>{report.rows.map((row) => <tr key={row.label} className={row.behind ? 'behind' : ''}>
          <th scope="row">{row.label}</th><td>{row.yours}</td><td>{row.theirs}</td></tr>)}</tbody>
      </table></div>
      <h2>What to fix first</h2>
      {fixes.length ? <ol>{fixes.map((row) => <li key={row.label}>{row.fix}</li>)}</ol> : <p>You do not trail on any of these checks.</p>}
      <div className="actions">
        <button type="button" onClick={() => download('comparison.csv', 'text/csv', toCsv(report.rows,
          report.a.result.origin, report.b.result.origin, report.a.createdAt, report.b.createdAt))}>Download CSV</button>
        <button type="button" onClick={() => download('comparison.json', 'application/json', JSON.stringify(report, null, 2))}>Download JSON</button>
      </div>
    </section>}
  </>;
}
