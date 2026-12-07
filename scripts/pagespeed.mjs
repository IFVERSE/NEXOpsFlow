const [target] = process.argv.slice(2);
const key = process.env.PAGESPEED_API_KEY;
if (!target || !key) throw new Error('Usage: set PAGESPEED_API_KEY and pass a public URL');
for (const strategy of ['mobile', 'desktop']) {
  const api = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  api.search = new URLSearchParams({ url: new URL(target).href, strategy, key }).toString();
  const response = await fetch(api, { signal: AbortSignal.timeout(90000) }).catch(() => null);
  if (!response?.ok) {
    console.error(`${strategy}: PageSpeed request failed (${response?.status ?? 'connection error'})`);
    process.exitCode = 1;
    continue;
  }
  const data = await response.json();
  const field = data.loadingExperience?.metrics;
  const audits = data.lighthouseResult?.audits;
  const metric = (value, target, scale = 1) => {
    const p75 = Number.isFinite(value) ? value / scale : null;
    return { p75, target, passes: p75 === null ? null : p75 <= target };
  };
  console.log(JSON.stringify({ strategy, url: target, urlFieldData: {
    lcpMs: metric(field?.LARGEST_CONTENTFUL_PAINT_MS?.percentile, 2500),
    inpMs: metric(field?.INTERACTION_TO_NEXT_PAINT?.percentile, 200),
    cls: metric(field?.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile, 0.1, 100),
  }, lab: {
    lcpMs: audits?.['largest-contentful-paint']?.numericValue ?? null,
    cls: audits?.['cumulative-layout-shift']?.numericValue ?? null,
    tbtMs: audits?.['total-blocking-time']?.numericValue ?? null,
  } }, null, 2));
}
