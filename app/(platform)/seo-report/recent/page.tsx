import Link from 'next/link';
import { redirect } from 'next/navigation';
import { loadExamticeSeoBrief } from '@/lib/examtice-seo-access';
import { WorkspaceState } from '../../workspace/workspace-state';
import { CompareSeoSnapshots } from './compare-snapshots';
import './recent.css';

export const metadata = {
  title: 'Examtice SEO evidence review · NEXOpsFlow',
  robots: { index: false, follow: false },
};

export default async function RecentSeoReportPage() {
  const result = await loadExamticeSeoBrief();
  if (result.state === 'signed-out') redirect('/sign-in?returnTo=seo-report');
  if (result.state !== 'ready') return <WorkspaceState state={result.state === 'missing' ? 'unavailable' : result.state} />;
  const { report } = result.brief;
  const { member } = result.access;

  return <main className="seo-update" aria-labelledby="seo-update-title">
    <header className="seo-update-hero">
      <div>
        <p className="seo-update-eyebrow"><span aria-hidden="true" />Latest Examtice evidence review</p>
        <h1 id="seo-update-title">SEO issues and approval plan</h1>
        <p className="seo-update-intro">A measured review of the supplied Search Console exports, with proposed checks and fixes for the team.</p>
        <p className="seo-update-status">{report.status}</p>
      </div>
      <div className="seo-update-actions">
        <a className="btn" href="/api/seo-report/recent-pdf">Download report and implementation PDF</a>
        <a className="btn btn-outline" href="/api/seo-report/recent-json">Download report data (JSON)</a>
      </div>
    </header>

    <aside className="seo-update-period" role="note">
      <strong>Period check:</strong> {report.period_notice}
      <small>Export set date: {report.as_of} · {report.evidence_period}</small>
    </aside>

    <section className="seo-update-metrics" aria-label="Measured Search Console export summaries">
      <article><span>Query export rows</span><strong>{report.performance.query_export.rows.toLocaleString()}</strong><small>24 clicks · 2,733 impressions</small></article>
      <article><span>Query export CTR</span><strong>{report.performance.query_export.ctr_percent.toFixed(2)}%</strong><small>Weighted position {report.performance.query_export.impression_weighted_position.toFixed(2)}</small></article>
      <article><span>Pages with canonical issue</span><strong>5</strong><small>Export status: not started</small></article>
      <article><span>Discovered, not indexed</span><strong>4</strong><small>URL-level reason unavailable</small></article>
    </section>

    <section className="seo-update-panel" aria-labelledby="performance-title">
      <div className="seo-update-heading"><div><p className="seo-update-eyebrow">Scope-separated source data</p><h2 id="performance-title">What the exports say</h2></div></div>
      <div className="seo-update-two-col">
        <article><h3>Queries.csv</h3><p>1000 rows sum to 24 clicks and 2,733 impressions (0.878% CTR, impression-weighted position 29.496). Excluding 3 queries over 256 characters leaves 997 rows and 2,726 impressions.</p>
          <p>Seven rows are in positions 4–15 with at least 30 impressions; five have CTR below 1%. The deterministic analyzer returned 13 opportunities. Those are suggestions, not predicted gains.</p></article>
        <article><h3>Devices.csv</h3><p>13 clicks and 727 impressions: mobile 10 / 618, desktop 2 / 103, tablet 1 / 6. This export is labeled Discover / Last 7 days and has different totals from Queries.csv.</p>
          <p>The query and device totals stay separate. No supplied page export means query-to-page attribution is unavailable.</p></article>
      </div>
      <p className="seo-update-source">Chart.csv is a Page Indexing affected-page chart, not Core Web Vitals: 1 affected page on Nov 23, rising to 5 on Dec 15–18, then 4 on Dec 19–21. It does not cover Dec 22–25.</p>
    </section>

    <section className="seo-update-issues" aria-labelledby="issues-title">
      <div className="seo-update-heading"><div><p className="seo-update-eyebrow">Measured or supplied findings</p><h2 id="issues-title">Issues and proposed solutions</h2></div><span>{report.issues.length} review items</span></div>
      {report.issues.map((issue, index) => <details className="seo-update-issue" key={issue.id} open={index === 0}>
        <summary><span className="seo-update-priority">{issue.priority}</span><strong>{issue.title}</strong><span className="seo-update-expand" aria-hidden="true">+</span></summary>
        <div className="seo-update-issue-body"><p className="seo-update-source">{issue.source} · {issue.evidence}</p><p>{issue.interpretation}</p>
          <h3>Proposed method</h3><ol>{issue.proposed_fix.map((step) => <li key={step}>{step}</li>)}</ol>
          <p className="seo-update-gate"><strong>Approval gate:</strong> {issue.approval_gate}</p>
        </div>
      </details>)}
    </section>

    <section className="seo-update-panel" aria-labelledby="approval-title">
      <div className="seo-update-heading"><div><p className="seo-update-eyebrow">No production change is pre-approved</p><h2 id="approval-title">Review, approve, validate</h2></div></div>
      <ol className="seo-update-steps">{report.approval_workflow.map((step) => <li key={step}>{step}</li>)}</ol>
      <div className="seo-update-actions"><Link className="btn" href="/seo-review?view=report">Open Examtice review and approval workspace</Link>
        <Link className="btn btn-outline" href="/admin?view=search">Open Search Console analysis</Link></div>
      <p className="seo-update-source">Search Console uploads and saved history remain Super Admin-only. Engineering reviewers/admins can review staged files. Sign-up by itself grants no Examtice access.</p>
    </section>

    <section className="seo-update-panel" aria-labelledby="compare-title">
      <div className="seo-update-heading"><div><p className="seo-update-eyebrow">Local in-browser comparison</p><h2 id="compare-title">Compare with an earlier NEXOpsFlow report</h2></div></div>
      <p>Download this JSON and compare it with a previous NEXOpsFlow review JSON. The file is read in this browser and is not uploaded. Confirm matching property, Search type, and date scope before interpreting differences.</p>
      <CompareSeoSnapshots current={report} />
    </section>

    <section className="seo-update-panel" aria-labelledby="team-title">
      <h2 id="team-title">How the team can use this</h2>
      <ul>{report.team_workflow ? Object.entries(report.team_workflow).map(([key, value]) => <li key={key}><strong>{key.replaceAll('_', ' ')}:</strong> {value}</li>) : null}</ul>
      <details><summary>Method and unavailable evidence</summary>
        <ol>{report.method.map((item) => <li key={item}>{item}</li>)}</ol>
        <ul>{report.unavailable.map((item) => <li key={item}>{item}</li>)}</ul>
        <p>Latest links export: 172 linking pages. Its top-target sample has 6 dev URLs / 162 internal links and 3 apex URLs / 35 internal links. These are uploaded export counts, not current crawl measurements.</p>
        <p>Empty exports: {report.empty_exports.join(', ')}. Empty means no data in that export, not zero site performance.</p>
      </details>
    </section>
    <footer className="seo-update-footer">Evidence snapshot {report.as_of} · {member.organizationName} · Access: {member.role} · Recommendations require review and site-owner approval.</footer>
  </main>;
}
