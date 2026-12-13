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
