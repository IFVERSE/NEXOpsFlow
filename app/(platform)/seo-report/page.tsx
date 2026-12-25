import Link from 'next/link';
import reportData from '@/reports/examtice-seo-report.json';
import defaultProduct from '@/backend/intelligence/nexops/default_product.json';
import { canReviewSeo } from '@/lib/platform-access';
import { workspaceMemberships } from '@/lib/workspace-data';
import { ImplementationTask } from './implementation-task';
import { OverviewDashboard, type EngineeringOverview } from './overview-dashboard';
import './seo-report.css';

export const metadata = {
  title: 'Examtice SEO Ranking & Growth Report | NEXOpsFlow',
  robots: { index: false, follow: false },
};

const report = reportData;
const number = (value: number) => value.toLocaleString('en-NG');
const percent = (value: number) => `${(value * 100).toFixed(2)}%`;

export default async function SeoReportPage() {
  const performance = report.performance;
  const latestCwv = report.technical.cwv.latest;
  const maxDeviceImpressions = Math.max(...performance.devices.map((item) => item.impressions), 1);
  const alertPage = `${defaultProduct.canonical_url.replace(/\/$/, '')}/exams/6a03134b46e9a202c00bd473`;
  const pageRows = performance.top_pages.slice(0, 8);
  const queryRows = performance.striking_distance_queries.slice(0, 8);
  const canCreateTask = await canReviewSeo();
  const access = canCreateTask ? await workspaceMemberships() : null;
  const engineeringWorkspace = access?.state === 'ready'
    ? access.memberships.find((member) => member.config.key === 'workspace-7' && member.role === 'admin')
    : undefined;
  let engineering: EngineeringOverview = { state: canCreateTask ? 'unavailable' : 'restricted' };
  if (canCreateTask && access?.state === 'ready' && engineeringWorkspace) {
    const statuses = ['To do', 'In progress', 'In review', 'Approved'];
    const [statusResults, recentResult] = await Promise.all([
      Promise.all(statuses.map((status) => access.supabase.from('studio_tasks').select('id', { count: 'exact', head: true })
        .eq('organization_id', engineeringWorkspace.organizationId).eq('workspace_key', 'engineering').eq('status', status))),
      access.supabase.from('studio_tasks').select('id,title,status,created_at')
        .eq('organization_id', engineeringWorkspace.organizationId).eq('workspace_key', 'engineering')
        .order('created_at', { ascending: false }).limit(8),
    ]);
    const allCountsAvailable = statusResults.every((result) => !result.error && result.count !== null);
    if (allCountsAvailable && !recentResult.error) {
      const counts = Object.fromEntries(statuses.map((status, index) => [status, statusResults[index].count ?? 0]));
      engineering = { state: 'ready', counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0), recent: recentResult.data ?? [] };
    }
  }

  return <main className="seo-report-page">
    <header className="seo-report-hero">
      <div><p className="seo-report-eyebrow">Examtice · Search visibility and acquisition</p>
        <h1>SEO Ranking &amp; Growth Report</h1><p>Prepare. Practise. Excel!</p>
        <small>Evidence snapshot: {report.as_of} · {report.metadata.Device ?? 'Device unavailable'} · {report.filters['Search type']} · {report.period.label}</small>
      </div>
      <div className="seo-report-actions"><a className="btn" href="/api/seo-report/pdf">Download PDF</a>
        <Link className="btn btn-outline" href="/admin?view=search">Manage stored Search Console exports</Link></div>
    </header>

    <OverviewDashboard canCreateTask={canCreateTask && !!engineeringWorkspace} engineering={engineering} />

    <section aria-labelledby="summary-title"><h2 id="summary-title">Current snapshot</h2>
      <p className="seo-report-source">Source: bundled Google Search Console CSV snapshot, retrieved 2026-12-18. This page currently reads the generated JSON artifact; uploading a newer export through Admin stores it in Supabase, but does not yet refresh this snapshot.</p>
      <div className="seo-report-notice"><strong>Coverage:</strong> the export is filtered to the last 7 days. It does not contain 3/12-month history, exact live keyword ranks, URL indexing reasons, leads, sales, or backlink metrics.</div>
    </section>

    <section aria-labelledby="device-title" className="seo-report-panel"><h2 id="device-title">Search visibility by device</h2>
      <p className="seo-report-source">Google Search Console · Devices.csv · {report.as_of}</p>
      <div className="seo-report-bars" role="img" aria-label="Impressions by device from the supplied Search Console export">
        {performance.devices.map((item) => <div className="seo-report-bar-row" key={item.value}>
          <span>{item.value}</span><div className="seo-report-bar-track"><i style={{ width: `${Math.max(2, item.impressions / maxDeviceImpressions * 100)}%` }} /></div>
          <b>{number(item.impressions)}</b><small>{number(item.clicks)} clicks · {percent(item.ctr)}</small>
        </div>)}
      </div>
    </section>

    <section aria-labelledby="alerts-title"><h2 id="alerts-title">Action center</h2>
      <div className="seo-report-alert-grid">
        <article className="seo-report-panel seo-report-alert">
          <p className="seo-report-eyebrow">Priority 1 · performance</p><h3>Mobile LCP: all pages reported slow</h3>
          <p>The supplied alert says 100% of pages load slowly on LCP. Its percentage denominator is not present in the CSV. The mobile Core Web Vitals chart covers {report.period.cwv_start} to {report.period.cwv_end}; the latest row reports {latestCwv.Poor} URLs as Poor. A separate, one-time robots-aware live crawl checked {report.live_crawl?.page_count ?? 'no'} pages on 2026-12-18; it did not measure field LCP.</p>
          <ol><li>Use the live crawl evidence below to validate route/canonical and server-rendered content.</li><li>Run mobile PageSpeed Insights for the homepage and the alert page; record the LCP element, field LCP availability, TTFB, render delay and image load delay.</li><li>Fix only the confirmed bottleneck, deploy, then repeat the same URL/device check.</li></ol>
          <div className="seo-report-actions"><a className="btn btn-outline" href={`https://pagespeed.web.dev/analysis?url=${encodeURIComponent(alertPage)}`} target="_blank" rel="noreferrer">Open mobile PageSpeed Insights</a></div>
          {report.live_crawl?.target && <div className="seo-report-crawl-finding"><h4>Live crawl observation · {report.live_crawl.retrieved_at}</h4><p>Alert URL response: HTTP {report.live_crawl.target.status}; canonical: <code>{report.live_crawl.target.canonical || 'missing'}</code>; raw HTML H1 count: {report.live_crawl.target.h1_count}; raw HTML word count: {report.live_crawl.target.words}.</p><p><strong>Interpretation:</strong> the crawler did not render JavaScript, so the H1/word count describes the raw HTML response and is not a finding about what a browser user sees. The canonical points to a different slug and should be checked against the exam record before changing it.</p></div>}
          <ImplementationTask canCreate={canCreateTask} />
          <p className="seo-report-source">A one-time read-only crawl has already run without changing DNS. For future managed queue runs, register the domain as a verified website asset. If the measured LCP is a hero image: serve responsive AVIF/WebP, reserve dimensions, set high fetch priority and avoid lazy loading above the fold. Also inspect server response time, blocking CSS/JS and font loading. Retest before claiming a fix.</p>
        </article>
        <article className="seo-report-panel seo-report-alert">
          <p className="seo-report-eyebrow">Priority 1 · page opportunity</p><h3>Clicks increased on this exam page</h3>
          <p><a href={alertPage} target="_blank" rel="noreferrer">{alertPage}</a></p>
          <p>The alert does not include its comparison dates or click delta. The supplied Pages.csv contains two host variants: the www row has 3 clicks / 84 impressions / average position 5.96; the exact apex row has 0 clicks / 4 impressions / average position 2.50. These are distinct export rows and must not be merged until the canonical redirect is checked.</p>
          <ol><li>Compare the GSC alert period with the prior equal-length period by query, device and country.</li><li>Confirm the apex/www canonical and redirect path.</li><li>Check page freshness, practice CTA, readiness-test starts and organic signups.</li></ol>
          <div className="seo-report-actions"><a className="btn" href={`https://search.google.com/search-console/performance/search-analytics?resource_id=${encodeURIComponent(defaultProduct.canonical_url)}`} target="_blank" rel="noreferrer">Inspect Search Console performance</a></div>
          <p className="seo-report-source">Source: user alert and Pages.csv · 2026-12-18. No click-change magnitude was supplied.</p>
        </article>
      </div>
    </section>

    <section aria-labelledby="rankings-title" className="seo-report-panel"><h2 id="rankings-title">Top-five ranking goal</h2>
      <p><strong>Goal:</strong> reach a measured top-five Google position for the agreed exam-intent keyword set in the target market. Search Console average positions in this report are period averages, not current exact ranks; the export cannot confirm top-five live SERP positions or SERP features.</p>
      <p className="seo-report-source">Start with observed query candidates from this export, then agree the tracked keyword list, Nigeria location, mobile/desktop, and check cadence. Compare verified live SERP observations and GSC query/page performance. No rank or traffic forecast is implied.</p>
      <div className="seo-report-table-wrap"><table><thead><tr><th>Observed query</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>GSC avg. position</th></tr></thead><tbody>
        {queryRows.map((row) => <tr key={row.value}><td>{row.value}</td><td>{number(row.clicks)}</td><td>{number(row.impressions)}</td><td>{percent(row.ctr)}</td><td>{row.position.toFixed(2)}</td></tr>)}
      </tbody></table></div>
    </section>

    <section aria-labelledby="pages-title" className="seo-report-panel"><h2 id="pages-title">Pages to review</h2>
      <p className="seo-report-source">Pages.csv · Search Console period averages · not exact live rankings.</p>
      <div className="seo-report-table-wrap"><table><thead><tr><th>Page</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Avg. position</th></tr></thead><tbody>
        {pageRows.map((row) => <tr key={row.value}><td><a href={row.value} target="_blank" rel="noreferrer">{row.value.replace('https://www.examtice.com', '')}</a></td><td>{number(row.clicks)}</td><td>{number(row.impressions)}</td><td>{percent(row.ctr)}</td><td>{row.position.toFixed(2)}</td></tr>)}
      </tbody></table></div>
    </section>

    <section aria-labelledby="competitor-title" className="seo-report-panel"><h2 id="competitor-title">Competitor and lead strategy</h2>
      <div className="seo-report-two-col"><article><h3>myschool.ng</h3><p>Public pages surface JAMB CBT practice, subject selection, timed/mock modes, lessons, syllabus, past questions, Q&amp;A and paid access.</p><p>Compete with original question explanations, a transparent readiness score, useful subject/year hubs and consent-based follow-up. Do not copy competitor content.</p><a href="https://myschool.ng/classroom/exam/jamb" target="_blank" rel="noreferrer">Observed JAMB product page</a></article>
        <article><h3>myschool.org</h3><p>Search results reviewed point to a U.S. school portal, not the Nigerian exam-prep product. No competitive ranking or product gap is inferred for this domain.</p></article></div>
      <div className="seo-report-notice"><strong>Lead measurement needed:</strong> track organic readiness starts/completions, consented email/WhatsApp leads, qualified leads and sales. The present exports contain no conversion data; numeric conversion targets should follow a measured baseline.</div>
    </section>

    <section aria-labelledby="roadmap-title"><h2 id="roadmap-title">Three-month roadmap</h2><div className="seo-report-roadmap">
      {report.roadmap.map((item) => <article key={`${item.month}-${item.weeks}`} className="seo-report-panel"><span className="seo-report-eyebrow">Month {item.month} · Weeks {item.weeks}</span><h3>{item.deliverable}</h3><p><strong>Owner:</strong> {item.owner}</p><p><strong>KPI:</strong> {item.kpi}</p><p className="seo-report-source"><strong>Measurement:</strong> {item.measurement}</p></article>)}
    </div></section>

    <section aria-labelledby="gaps-title" className="seo-report-panel"><h2 id="gaps-title">Data gaps and sources</h2>
      <ul>{report.data_gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>
      <details><summary>Dataset provenance</summary><ul>{report.sources.map((source) => <li key={source.name}><strong>{source.name}</strong> · {source.scope} · retrieved {source.retrieved_at}</li>)}</ul></details>
      <p className="seo-report-source">Backlinks: Data unavailable. No Search Console Links export or backlink provider is configured. Indexing status, 3/12-month trends and exact rank tracking also remain unavailable.</p>
    </section>
    <footer className="seo-report-footer">Report snapshot {report.as_of} · All figures are source-labeled observations; targets are goals, not forecasts.</footer>
  </main>;
}
