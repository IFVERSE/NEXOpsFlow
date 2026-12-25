'use client';

import { useState } from 'react';

type Snapshot = {
  schema_version: number;
  report_id: string;
  property: string;
  as_of: string;
  performance: { query_export: { clicks: number; impressions: number; ctr_percent: number } };
  issues: { id: string; evidence: string }[];
};

function isSnapshot(value: unknown): value is Snapshot {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<Snapshot>;
  return item.schema_version === 1 && typeof item.report_id === 'string' && typeof item.property === 'string'
    && typeof item.as_of === 'string' && typeof item.performance?.query_export?.clicks === 'number'
    && typeof item.performance.query_export.impressions === 'number'
    && typeof item.performance.query_export.ctr_percent === 'number' && Array.isArray(item.issues);
}

export function CompareSeoSnapshots({ current }: { current: Snapshot }) {
  const [previous, setPrevious] = useState<Snapshot | null>(null);
  const [message, setMessage] = useState('');
  const [reading, setReading] = useState(false);

  async function selectFile(file?: File) {
    setPrevious(null);
    setMessage('');
    if (!file) return;
    if (file.size > 1024 * 1024) { setMessage('Choose a report JSON file smaller than 1 MiB.'); return; }
    setReading(true);
    try {
      const data: unknown = JSON.parse(await file.text());
      if (!isSnapshot(data)) throw new Error('This is not a supported NEXOpsFlow report snapshot.');
      if (data.property !== current.property) throw new Error('The property differs. Compare reports for the same property.');
      setPrevious(data);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The report file could not be read.');
    } finally { setReading(false); }
  }

  const issueCount = (snapshot: Snapshot, id: string) => snapshot.issues.find((issue) => issue.id === id)?.evidence ?? 'not reported';
  const delta = (now: number, before: number) => `${now - before > 0 ? '+' : ''}${(now - before).toLocaleString()}`;

  return <div className="seo-update-compare">
    <label htmlFor="previous-seo-snapshot">Earlier report JSON</label>
    <input id="previous-seo-snapshot" type="file" accept="application/json,.json" onChange={(event) => void selectFile(event.target.files?.[0])} />
    <p className="seo-update-source">{reading ? 'Reading report in this browser…' : 'No file is sent to NEXOpsFlow or stored.'}</p>
    {message && <p role="alert">{message}</p>}
    {previous && <div role="status" aria-live="polite">
      <p>Comparing {previous.as_of} with {current.as_of}. Confirm the export periods and filters match before treating these deltas as progress.</p>
      <div className="seo-update-compare-grid">
        <article><strong>Query clicks</strong><span>{previous.performance.query_export.clicks.toLocaleString()} → {current.performance.query_export.clicks.toLocaleString()} ({delta(current.performance.query_export.clicks, previous.performance.query_export.clicks)})</span></article>
        <article><strong>Query impressions</strong><span>{previous.performance.query_export.impressions.toLocaleString()} → {current.performance.query_export.impressions.toLocaleString()} ({delta(current.performance.query_export.impressions, previous.performance.query_export.impressions)})</span></article>
        <article><strong>Query CTR</strong><span>{previous.performance.query_export.ctr_percent.toFixed(2)}% → {current.performance.query_export.ctr_percent.toFixed(2)}%</span></article>
        <article><strong>Canonical issue export</strong><span>{issueCount(previous, 'canonical-duplicates')} → {issueCount(current, 'canonical-duplicates')}</span></article>
        <article><strong>Discovered, not indexed export</strong><span>{issueCount(previous, 'discovered-not-indexed')} → {issueCount(current, 'discovered-not-indexed')}</span></article>
      </div>
    </div>}
  </div>;
}
