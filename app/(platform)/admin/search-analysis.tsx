'use client';

import { useState, useTransition } from 'react';
import { analyseSearch, analyseSearchBundle, getSearchAnalysisHistory } from './analyse';
import type { AnalysisHistoryItem } from '@/lib/search-analysis-store';

type Result = Awaited<ReturnType<typeof analyseSearchBundle>>;
type SingleResult = Awaited<ReturnType<typeof analyseSearch>>;
type Row = { value: string; clicks: number; impressions: number; ctr: number; position: number };
const percent = (value: number) => `${(value * 100).toFixed(2)}%`;

function Rows({ title, rows }: { title: string; rows: Row[] }) {
  return <details className="mt-4">
    <summary>{title} ({rows.length})</summary>
    {!rows.length ? <p>No rows meet this filter.</p> : <div className="overflow-x-auto"><table className="w-full text-left">
      <thead><tr><th>Query or URL</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Position</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.value}><td className="break-all">{row.value}</td><td>{row.clicks}</td><td>{row.impressions}</td>
        <td>{percent(row.ctr)}</td><td>{row.position.toFixed(1)}</td></tr>)}</tbody>
    </table></div>}
  </details>;
}

export default function SearchAnalysis({ enabled, initialHistory, historyError }: {
  enabled: boolean; initialHistory: AnalysisHistoryItem[]; historyError: string | null;
}) {
  const [result, setResult] = useState<Result>();
  const [singleResult, setSingleResult] = useState<SingleResult>();
  const [pending, setPending] = useState(false);
  const [history, setHistory] = useState(initialHistory);
  const [historyMessage, setHistoryMessage] = useState(historyError);
  const [refreshingHistory, startHistoryRefresh] = useTransition();
  const refreshHistory = () => startHistoryRefresh(async () => {
    const updated = await getSearchAnalysisHistory();
    setHistory(updated.data);
    setHistoryMessage(updated.error);
  });
  const data = result && 'data' in result ? result.data : undefined;
  const single = singleResult && 'data' in singleResult ? singleResult.data : undefined;
  return <>
    <section className="card key-form p-5">
      <h2>Search Console opportunity analysis</h2>
      <p>Upload a ZIP that preserves the original export folders and contains Search Console performance, coverage, crawl, Core Web Vitals CSVs and the sitemap XML. The Python service processes it in memory (512 KiB upload, 8 MiB expanded, 80 files).</p>
      <p>Uploaded data remains an unverified snapshot. Query and page exports are analyzed separately; the report does not infer query-to-page attribution. Nothing is published.</p>
      {!enabled ? <p role="status">The Python analysis service is not configured.</p> :
        <form className="flex flex-wrap items-end gap-3" onSubmit={async event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setPending(true);
          setResult(undefined);
          try { setResult(await analyseSearchBundle(form)); }
          catch { setResult({ error: 'Upload failed. Check the ZIP and retry.' }); }
          finally { setPending(false); refreshHistory(); }
        }}>
          <label>Export bundle (.zip)<input type="file" name="bundle" accept=".zip,application/zip" required disabled={pending}
            onChange={event => {
              setResult(undefined);
              const input = event.currentTarget;
              input.setCustomValidity((input.files?.[0]?.size ?? 0) > 524288 ? 'Choose a ZIP up to 512 KiB.' : '');
            }} /></label>
          <button className="btn" disabled={pending}>{pending ? 'Analysing…' : 'Analyse full export bundle'}</button>
        </form>}
      {result && 'error' in result && <p role="alert">{result.error}</p>}
    </section>
    <section className="card key-form p-5">
      <h2>Single Search Console CSV</h2>
      <p>For query-only analysis, upload a UTF-8 CSV with Top queries, Clicks, Impressions and Position. It is processed in memory.</p>
      {!enabled ? <p role="status">The Python analysis service is not configured.</p> : <form className="flex flex-wrap items-end gap-3" onSubmit={async event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setPending(true);
        setSingleResult(undefined);
        try { setSingleResult(await analyseSearch(form)); }
        catch { setSingleResult({ error: 'Upload failed. Check the file size and retry.' }); }
        finally { setPending(false); refreshHistory(); }
      }}>
        <label>Search Console CSV<input type="file" name="export" accept=".csv,text/csv" required disabled={pending}
          onChange={event => {
            setSingleResult(undefined);
            const input = event.currentTarget;
            input.setCustomValidity((input.files?.[0]?.size ?? 0) > 524288 ? 'Choose a CSV up to 512 KiB.' : '');
          }} /></label>
        <button className="btn btn-outline" disabled={pending}>{pending ? 'Analysing…' : 'Analyse CSV'}</button>
      </form>}
      {singleResult && 'error' in singleResult && <p role="alert">{singleResult.error}</p>}
      {single && <div className="mt-4">
        <p role="status">{single.queries} queries · {single.totals.impressions.toLocaleString()} impressions · {single.totals.clicks} clicks</p>
        <p>Additional clicks are estimates based on the uploaded data calibration, not promises.</p>
        {single.opportunities.map(item => <article key={item.query}><h3>{item.query}</h3>
          <p>Position {item.position} · {item.intent} · Estimated extra clicks {item.estimated_extra_clicks}</p>
          <p>{item.action} · {item.estimate_basis}</p></article>)}
        <details><summary>Competing pages ({single.cannibalisation.length})</summary>
          {single.cannibalisation.map(item => <p key={item.query}><strong>{item.query}</strong> — {item.pages.join(' · ')}</p>)}
        </details>
        <details><summary>Related query groups ({single.clusters.length})</summary>
          {single.clusters.map(group => <p key={group[0]}>{group.join(' · ')}</p>)}
        </details>
      </div>}
    </section>
    <section className="card key-form p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2>Saved analysis history</h2><p>Private to your Super Admin account. Original uploads are retained for download.</p></div>
        <button className="btn btn-outline" type="button" disabled={refreshingHistory} onClick={refreshHistory}>
          {refreshingHistory ? 'Refreshing…' : 'Refresh history'}
        </button>
      </div>
      {historyMessage && <p role="alert">{historyMessage}</p>}
      {!historyMessage && history.length === 0 && <p>No saved analysis runs yet.</p>}
      <ul aria-label="Saved analysis runs" className="mt-4 space-y-3">
        {history.map(run => <li className="rounded-xl border p-4" key={run.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3>{run.target_url}</h3>
              <p>{new Date(run.created_at).toLocaleString()} · {run.analyzer_version} · <span className="capitalize">{run.status}</span></p>
              {run.error && <p role="status">{run.error}</p>}
            </div>
            <ul aria-label="Saved source exports" className="flex flex-wrap gap-3">
              {run.exports.map(source => <li key={source.id}>
                <a className="btn btn-outline" href={`/api/admin/search-analysis/${run.id}/exports/${source.id}`}>
                  Download {source.filename} ({Math.ceil(source.byte_size / 1024)} KiB)
                </a>
              </li>)}
            </ul>
          </div>
        </li>)}
      </ul>
    </section>
    {data && <>
      <section className="card key-form p-5 break-words">
        <h2>Evidence snapshot</h2>
        <p role="status">{data.evidence_label} · {data.performance.query_rows} query rows · {data.performance.page_rows} page rows · {data.sitemap.urls} sitemap URLs</p>
        <p>{(data.performance.property_totals ?? data.performance.query_totals).clicks} {(data.performance.property_totals ? 'property clicks' : 'query-export clicks')} · {(data.performance.property_totals ?? data.performance.query_totals).impressions.toLocaleString()} {(data.performance.property_totals ? 'property impressions' : 'query-export impressions (export-row sum, not a property total)')}</p>
        <h3>Topic patterns by observed impressions</h3>
        <ul>{Object.entries(data.performance.query_impressions_by_topic_pattern).sort((a, b) => b[1] - a[1]).map(([label, count]) =>
          <li key={label}>{label}: {count.toLocaleString()} impressions</li>)}</ul>
        <Rows title="Top pages by clicks" rows={data.performance.top_pages_by_clicks} />
        <Rows title="Striking-distance queries (30+ impressions, positions 4–15)" rows={data.performance.striking_distance_queries} />
        <Rows title="Low-CTR queries under 1% (same thresholds)" rows={data.performance.low_ctr_queries_below_1_percent} />
        <Rows title="Striking-distance pages (100+ impressions, positions 4–15)" rows={data.performance.striking_distance_pages} />
        <Rows title="Low-CTR pages under 1% (same thresholds)" rows={data.performance.low_ctr_pages_below_1_percent} />
      </section>
      <section className="card key-form p-5 break-words">
        <h2>Technical signals</h2>
        {data.technical.coverage_export_found ? <><h3>Coverage issue rows (uploaded export)</h3><ul>
          {Object.entries(data.technical.coverage_issue_counts).map(([label, count]) => <li key={label}>{label}: {count}</li>)}
        </ul></> : <p>Coverage export not detected.</p>}
        {data.technical.cwv_export_found ? <><h3>Core Web Vitals rows (uploaded export)</h3><ul>
          {Object.entries(data.technical.core_web_vitals_counts).map(([label, count]) => <li key={label}>{label}: {count}</li>)}
        </ul></> : <p>Core Web Vitals export not detected.</p>}
        {data.technical.crawl_export_found ? <>
          {data.technical.crawl_summary&&<><h3>Crawl summary</h3><p>{data.technical.crawl_summary.start_date} to {data.technical.crawl_summary.end_date} · {data.technical.crawl_summary.total_requests.toLocaleString()} requests across {data.technical.crawl_summary.daily_rows} days</p>
            <p>Latest day {data.technical.crawl_summary.latest_date}: {data.technical.crawl_summary.latest_requests.toLocaleString()} requests · {data.technical.crawl_summary.latest_download_bytes?.toLocaleString() ?? 'n/a'} bytes · {data.technical.crawl_summary.latest_avg_response_ms ?? 'n/a'} ms average response</p></>}
          <h3>Crawl request distribution</h3>{Object.entries(data.technical.crawl_distributions).map(([category, values])=><section key={category}>
            <h4>{category.replaceAll('_',' ')}</h4><ul>{Object.entries(values).map(([label, ratio])=><li key={label}>{label}: {percent(ratio)}</li>)}</ul>
          </section>)}
          <h3>Crawl requests by host</h3><ul>{Object.entries(data.technical.crawl_requests_by_host).map(([label, count])=>
          <li key={label}>{label}: {count}</li>)}</ul></> : <p>Crawl statistics export not detected.</p>}
        <h3>Striking-distance pages absent from uploaded sitemap paths</h3>
        {data.sitemap.striking_distance_pages_missing.length ? <ul>{data.sitemap.striking_distance_pages_missing.map(url => <li className="break-all" key={url}>{url}</li>)}</ul>
          : <p>None identified (or the bundle did not include sitemap XML).</p>}
        <p>{data.sitemap.comparison_note}</p>
        {data.generative_search && <><h3>Generative-search export</h3>
          <p>{data.generative_search.scope} · {data.generative_search.rows} rows{data.generative_search.page ? ` · selected page ${data.generative_search.page}` : ''}</p>
          <p>{data.generative_search.last_7_days_clicks} clicks · {data.generative_search.last_7_days_impressions.toLocaleString()} impressions · {data.generative_search.last_7_days_ctr===null?'CTR n/a':percent(data.generative_search.last_7_days_ctr)} in the last 7 days</p>
          {data.generative_search.previous_7_days_clicks!==null&&data.generative_search.previous_7_days_impressions!==null&&<p>Previous 7 days: {data.generative_search.previous_7_days_clicks} clicks · {data.generative_search.previous_7_days_impressions.toLocaleString()} impressions</p>}
        </>}
      </section>
      <section className="card key-form p-5">
        <h2>Evidence limitations</h2>
        <ul>{data.limitations.map(item => <li key={item}>{item}</li>)}</ul>
        {data.source_metadata.length > 0 && <details><summary>Source metadata</summary><ul>{data.source_metadata.map(item => <li key={item}>{item}</li>)}</ul></details>}
        <p>For page optimization, open a verified website workspace → Tools → SEO metadata and content optimization. Select separate query and page rows from this report and enter them independently; the workflow never treats them as joined evidence. Its five opportunity components must score at least 70/100 and remain marked unverified until validated. A reviewer approves every proposal, and a person applies it manually.</p>
      </section>
    </>}
  </>;
}
