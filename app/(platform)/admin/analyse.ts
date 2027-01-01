'use server';

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { canReviewSeo } from '@/lib/platform-access';
import { getAnalysisServiceKey } from '@/lib/vercel-connect-analysis-key';
import { completeAnalysisRun, createAnalysisRun, failAnalysisRun, listAnalysisHistory,
  safeExportFilename, saveAnalysisExport } from '@/lib/search-analysis-store';
import defaultProduct from '@/backend/intelligence/nexops/default_product.json';

const report = z.object({
  queries: z.number(),
  totals: z.object({ clicks: z.number(), impressions: z.number() }),
  opportunities: z.array(z.object({
    query: z.string(), position: z.number(), intent: z.string(), action: z.string(),
    estimated_extra_clicks: z.number(), estimate_basis: z.string(),
  })),
  cannibalisation: z.array(z.object({ query: z.string(), pages: z.array(z.string()) })),
  clusters: z.array(z.array(z.string())),
});

const bundleReport = z.object({
  evidence_label: z.string(),
  performance: z.object({
    query_rows: z.number(), page_rows: z.number(),
    query_totals: z.object({ clicks: z.number(), impressions: z.number() }),
    property_totals: z.object({ clicks: z.number(), impressions: z.number(), ctr: z.number(), chart_days: z.number() }).nullable(),
    top_pages_by_clicks: z.array(z.object({ value: z.string(), clicks: z.number(), impressions: z.number(), ctr: z.number(), position: z.number() })),
    striking_distance_queries: z.array(z.object({ value: z.string(), clicks: z.number(), impressions: z.number(), ctr: z.number(), position: z.number() })),
    low_ctr_queries_below_1_percent: z.array(z.object({ value: z.string(), clicks: z.number(), impressions: z.number(), ctr: z.number(), position: z.number() })),
    striking_distance_pages: z.array(z.object({ value: z.string(), clicks: z.number(), impressions: z.number(), ctr: z.number(), position: z.number() })),
    low_ctr_pages_below_1_percent: z.array(z.object({ value: z.string(), clicks: z.number(), impressions: z.number(), ctr: z.number(), position: z.number() })),
    query_impressions_by_topic_pattern: z.record(z.string(), z.number()),
  }),
  sitemap: z.object({ urls: z.number(), striking_distance_pages_missing: z.array(z.string()), comparison_note: z.string() }),
  technical: z.object({ coverage_issue_counts: z.record(z.string(), z.number()), crawl_distributions: z.record(z.string(), z.record(z.string(), z.number())),
    crawl_requests_by_host: z.record(z.string(), z.number()), core_web_vitals_counts: z.record(z.string(), z.number()),
    crawl_summary: z.object({ start_date: z.string(), end_date: z.string(), daily_rows: z.number(), total_requests: z.number(),
      latest_date: z.string(), latest_requests: z.number(), latest_download_bytes: z.number().nullable(),
      latest_avg_response_ms: z.number().nullable() }).nullable(),
    coverage_export_found: z.boolean(), crawl_export_found: z.boolean(), cwv_export_found: z.boolean() }),
  generative_search: z.object({ scope: z.string(), rows: z.number(), page: z.string(),
    last_7_days_clicks: z.number(), last_7_days_impressions: z.number(), last_7_days_ctr: z.number().nullable(),
    previous_7_days_clicks: z.number().nullable(), previous_7_days_impressions: z.number().nullable() }).nullable(),
  limitations: z.array(z.string()), source_metadata: z.array(z.string()),
});

const MAX_UPLOAD_BYTES = 524288;
const TARGET_URL = defaultProduct.canonical_url.replace(/\/$/, '');
const ANALYZER_VERSION = 'gsc-analyzer-2026-12-14';

async function analyseAndSave<T>(fileValue: FormDataEntryValue | null, options: {
  schema: z.ZodType<T>;
  contentType: 'text/csv' | 'application/zip';
}) {
  if (!await canReviewSeo()) return { error: 'Sign in as a Super Admin to analyse exports.' };
  const file = fileValue;
  if (!(file instanceof File) || !file.size || file.size > MAX_UPLOAD_BYTES) {
    return { error: options.contentType === 'text/csv'
      ? 'Choose a non-empty CSV file up to 512 KiB.'
      : 'Choose a non-empty ZIP file up to 512 KiB.' };
  }
  const base = process.env.NEXOPS_INTELLIGENCE_URL || process.env.NEXOPS_ANALYSIS_URL;
  const unavailable = { error: 'Search analysis is unavailable. Check the service connection and retry.' };
  if (!base) return unavailable;
  let key: string | undefined;
  try {
    key = await getAnalysisServiceKey();
  } catch {
    return unavailable;
  }
  if (!key || key.length < 32) return unavailable;
  let analyzerUrl: URL;
  try {
    analyzerUrl = new URL(base);
  } catch {
    return unavailable;
  }
  if (analyzerUrl.pathname === '/') analyzerUrl.pathname = '/v1/search-analysis';
  if (analyzerUrl.protocol !== 'https:' && !(analyzerUrl.protocol === 'http:' && analyzerUrl.hostname === '127.0.0.1')) return unavailable;

  let bytes: Buffer;
  try {
    bytes = Buffer.from(await file.arrayBuffer());
  } catch {
    return { error: 'The uploaded file could not be read. Choose it again and retry.' };
  }
  if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES) return { error: 'The uploaded file exceeds the 512 KiB limit.' };

  const encoding = options.contentType === 'application/zip' ? 'base64' as const : 'utf-8' as const;
  let content: string;
  try {
    // Strict decoding keeps the saved CSV byte-for-byte; Postgres text cannot hold NUL.
    content = encoding === 'base64' ? bytes.toString('base64')
      : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    if (content.includes('\u0000')) throw new Error('NUL byte');
  } catch {
    return { error: 'Save the CSV with UTF-8 encoding and upload it again.' };
  }

  const created = await createAnalysisRun(TARGET_URL, ANALYZER_VERSION);
  if (created.error || !created.id) return { error: 'Analysis history is not available. The export was not processed.' };
  const runId = created.id;
  const savedExport = await saveAnalysisExport({
    run_id: runId,
    format: options.contentType,
    encoding,
    filename: safeExportFilename(file.name),
    content,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    byte_size: bytes.length,
  });
  if (savedExport.error || !savedExport.id) {
    const failed = await failAnalysisRun(runId, 'The uploaded export could not be saved.');
    return { error: failed.error
      ? 'The export could not be saved, and the run status could not be recorded.'
      : 'The export could not be saved. No analysis result is marked complete.', runId };
  }

  try {
    const response = await fetch(analyzerUrl, {
      method: 'POST', body: new Uint8Array(bytes), cache: 'no-store', redirect: 'error',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': options.contentType },
      signal: AbortSignal.timeout(options.contentType === 'text/csv' ? 20000 : 30000),
    });
    if (response.status === 422) {
      const message = options.contentType === 'text/csv'
        ? 'Check the CSV headers, row count and numeric values.'
        : 'The ZIP must preserve export folders, contain valid GSC CSVs and sitemap XML, and stay within the documented limits.';
      const failed = await failAnalysisRun(runId, message);
      return { error: failed.error ? 'Analysis failed, and its status could not be recorded.' : message, runId };
    }
    if (!response.ok) {
      const failed = await failAnalysisRun(runId, 'The analysis service did not complete the run.');
      return { error: failed.error ? 'Analysis failed, and its status could not be recorded.' : unavailable.error, runId };
    }
    const parsed = options.schema.safeParse(await response.json());
    if (!parsed.success) {
      const failed = await failAnalysisRun(runId, 'The analysis service returned an invalid report.');
      return { error: failed.error ? 'Analysis failed, and its status could not be recorded.' : unavailable.error, runId };
    }
    const completed = await completeAnalysisRun(runId, parsed.data);
    if (completed.error) {
      await failAnalysisRun(runId, 'The report could not be saved to analysis history.');
      return { error: 'The report could not be saved to history, so it is not marked complete.', runId };
    }
    return { data: parsed.data, runId, exportId: savedExport.id };
  } catch {
    const failed = await failAnalysisRun(runId, 'The analysis service could not be reached.');
    return { error: failed.error ? 'Analysis failed, and its status could not be recorded.' : unavailable.error, runId };
  }
}

export async function analyseSearch(form: FormData) {
  return analyseAndSave(form.get('export'), { schema: report, contentType: 'text/csv' });
}

export async function analyseSearchBundle(form: FormData) {
  return analyseAndSave(form.get('bundle'), { schema: bundleReport, contentType: 'application/zip' });
}

export async function getSearchAnalysisHistory() {
  return listAnalysisHistory();
}
