'use server';

import { z } from 'zod';
import { canReviewSeo } from '@/lib/platform-access';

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

export async function analyseSearch(form: FormData) {
  if (!await canReviewSeo()) return { error: 'Sign in as a Super Admin to analyse exports.' };
  const file = form.get('export');
  if (!(file instanceof File) || !file.size || file.size > 524288) {
    return { error: 'Choose a non-empty CSV file up to 512 KiB.' };
  }
  const key = process.env.NEXOPS_ANALYSIS_KEY;
  const base = process.env.NEXOPS_ANALYSIS_URL;
  const unavailable = { error: 'Search analysis is unavailable. Check the service connection and retry.' };
  if (!base || !key || key.length < 32) return unavailable;
  try {
    const url = new URL(base);
    if (url.pathname === '/') url.pathname = '/v1/search-analysis';
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')) return unavailable;
    const response = await fetch(url, {
      method: 'POST', body: file, cache: 'no-store', redirect: 'error',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'text/csv' },
      signal: AbortSignal.timeout(20000),
    });
    if (response.status === 422) return { error: 'Check the CSV headers, row count and numeric values.' };
    if (!response.ok) return unavailable;
    return { data: report.parse(await response.json()) };
  } catch {
    return unavailable;
  }
}

export async function analyseSearchBundle(form: FormData) {
  if (!await canReviewSeo()) return { error: 'Sign in as a Super Admin to analyse exports.' };
  const file = form.get('bundle');
  if (!(file instanceof File) || !file.size || file.size > 524288) {
    return { error: 'Choose a non-empty ZIP file up to 512 KiB.' };
  }
  const key = process.env.NEXOPS_ANALYSIS_KEY;
  const base = process.env.NEXOPS_ANALYSIS_URL;
  const unavailable = { error: 'Search analysis is unavailable. Check the service connection and retry.' };
  if (!base || !key || key.length < 32) return unavailable;
  try {
    const url = new URL(base);
    if (url.pathname === '/') url.pathname = '/v1/search-analysis';
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')) return unavailable;
    const response = await fetch(url, {
      method: 'POST', body: file, cache: 'no-store', redirect: 'error',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/zip' },
      signal: AbortSignal.timeout(30000),
    });
    if (response.status === 422) return { error: 'The ZIP must preserve export folders, include valid GSC CSVs and sitemap XML, and stay within the documented limits.' };
    if (!response.ok) return unavailable;
    return { data: bundleReport.parse(await response.json()) };
  } catch {
    return unavailable;
  }
}
