'use client';

import { useState } from 'react';
import { analyseSearch } from './analyse';

export default function SearchAnalysis({ enabled }: { enabled: boolean }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof analyseSearch>>>();
  const [pending, setPending] = useState(false);
  const data = result && 'data' in result ? result.data : undefined;
  return <>
    <section className="card key-form p-5">
      <h2>Search Console analysis</h2>
      <p>Upload a UTF-8 CSV with Query, Clicks, Impressions and Position. Include Page to compare competing URLs.
        Up to 5,000 rows and 512 KiB. The service processes your export in memory.</p>
      {!enabled ? <p role="status">The Python analysis service is not configured.</p> :
        <form className="flex flex-wrap items-end gap-3" onSubmit={async event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setPending(true);
          setResult(undefined);
          try { setResult(await analyseSearch(form)); }
          catch { setResult({ error: 'Upload failed. Check the file size and retry.' }); }
          finally { setPending(false); }
        }}>
          <label>Search Console CSV<input type="file" name="export" accept=".csv,text/csv" required disabled={pending}
            onChange={event => {
              setResult(undefined);
              const input = event.currentTarget;
              input.setCustomValidity((input.files?.[0]?.size ?? 0) > 524288 ? 'Choose a file up to 512 KiB.' : '');
            }} /></label>
          <button className="btn" disabled={pending}>{pending ? 'Analysing…' : 'Analyse export'}</button>
        </form>}
      {result && 'error' in result && <p role="alert">{result.error}</p>}
    </section>
    {data && <section className="card key-form p-5 break-words">
      <h2>Search opportunities</h2>
      <p role="status">{data.queries} queries · {data.totals.impressions} impressions · {data.totals.clicks} clicks</p>
      <p>Additional clicks are estimates based on a target position and a calibrated click-through rate.</p>
      {!data.opportunities.length && <p>No query reached one estimated additional click.</p>}
      {data.opportunities.map(item => <article key={item.query}>
        <h3>{item.query}</h3>
        <p>Position {item.position} · {item.intent} · Estimated extra clicks {item.estimated_extra_clicks}</p>
        <p>{item.action} · {item.estimate_basis}</p>
      </article>)}
      <details><summary>Competing pages ({data.cannibalisation.length})</summary>
        {data.cannibalisation.map(item => <p key={item.query}><strong>{item.query}</strong> — {item.pages.join(' · ')}</p>)}
      </details>
      <details><summary>Related query groups ({data.clusters.length})</summary>
        {data.clusters.map(group => <p key={group[0]}>{group.join(' · ')}</p>)}
      </details>
    </section>}
  </>;
}
