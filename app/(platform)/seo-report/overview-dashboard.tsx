import Link from 'next/link';
import report from '@/reports/examtice-seo-report.json';
import { ImplementationTask } from './implementation-task';
import { RefreshReport } from './refresh-report';

export type EngineeringOverview =
  | { state: 'ready'; total: number; counts: Record<string, number>; recent: { id: string; title: string; status: string; created_at: string }[] }
  | { state: 'unavailable' | 'restricted' };

const format = (value: number) => value.toLocaleString('en-NG');
const formatDate = (value: string) => new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium' }).format(new Date(value));

function CwvTrend() {
  const points = report.technical.cwv.trend;
  const width = 720;
  const height = 230;
  const padX = 22;
  const padY = 24;
  const max = Math.max(...points.map((point) => point.poor), 1);
  const coords = points.map((point, index) => ({
    x: points.length < 2 ? width / 2 : padX + index * (width - padX * 2) / (points.length - 1),
    y: height - padY - point.poor * (height - padY * 2) / max,
    ...point,
  }));
  const first = coords[0];
  const last = coords.at(-1);
  const polyline = coords.map(({ x, y }) => `${x},${y}`).join(' ');
  const fill = first && last ? `${first.x},${height - padY} ${polyline} ${last.x},${height - padY}` : '';

  if (!points.length) return <p className="seo-report-empty">Data unavailable: no daily Core Web Vitals rows were included in Chart.csv.</p>;
  return <>
    <svg className="seo-report-trend" viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby="cwv-trend-title cwv-trend-desc">
      <title id="cwv-trend-title">Poor mobile Core Web Vitals URLs by date</title>
      <desc id="cwv-trend-desc">Google Search Console Chart.csv contains {points.length} daily observations from {points[0].date} to {points.at(-1)?.date}. Poor URL counts are plotted directly from the supplied file.</desc>
      {[0, .5, 1].map((ratio) => {
        const y = padY + ratio * (height - padY * 2);
        return <g key={ratio}><line x1={padX} y1={y} x2={width - padX} y2={y} className="seo-report-chart-grid" /><text x={padX} y={y - 5} className="seo-report-chart-label">{Math.round(max * (1 - ratio))}</text></g>;
      })}
      <polygon points={fill} className="seo-report-chart-fill" />
      <polyline points={polyline} className="seo-report-chart-line" />
      {coords.filter((_, index) => index === 0 || index === coords.length - 1).map((point) => <circle key={point.date} cx={point.x} cy={point.y} r="5" className="seo-report-chart-dot"><title>{point.date}: {format(point.poor)} poor URLs</title></circle>)}
      <text x={padX} y={height - 2} className="seo-report-chart-label">{points[0].date}</text>
      <text x={width - padX} y={height - 2} textAnchor="end" className="seo-report-chart-label">{points.at(-1)?.date}</text>
    </svg>
    <p className="seo-report-source">Source: Google Search Console mobile Core Web Vitals export, Chart.csv · {points.length} daily rows · {report.technical.cwv.source}</p>
  </>;
}

export function OverviewDashboard({ canCreateTask, engineering }: { canCreateTask: boolean; engineering: EngineeringOverview }) {
  const performance = report.performance;
  const devices = performance.devices;
  const maxImpressions = Math.max(...devices.map((device) => device.impressions), 1);
  const statusOrder = ['To do', 'In progress', 'In review', 'Approved'];
  const totalTasks = engineering.state === 'ready' ? engineering.total : 0;

  return <section className="seo-report-dashboard" aria-labelledby="dashboard-title">
    <div className="seo-report-dashboard-heading">
      <div><p className="seo-report-eyebrow">Super Admin overview · Examtice</p><h2 id="dashboard-title">Search growth and execution</h2>
        <p>Source-stamped performance, observed technical work and the Engineering task path.</p></div>
      <div className="seo-report-actions"><span className="seo-report-live-stamp">Snapshot retrieved {report.retrieved_at}</span><RefreshReport /></div>
    </div>

    <div className="seo-report-dashboard-kpis" aria-label="Examtice search performance summary">
      <article><span>Search clicks</span><strong>{format(performance.sitewide_proxy.clicks)}</strong><small>Google Search Console · device export</small></article>
      <article><span>Search impressions</span><strong>{format(performance.sitewide_proxy.impressions)}</strong><small>Google Search Console · device export</small></article>
      <article><span>Click-through rate</span><strong>{(performance.sitewide_proxy.ctr * 100).toFixed(2)}%</strong><small>Device aggregate · {report.period.label}</small></article>
      <article><span>Poor mobile CWV URLs</span><strong>{report.technical.cwv.latest.Poor}</strong><small>As of {report.technical.cwv.latest.Date}</small></article>
    </div>

    <div className="seo-report-dashboard-grid">
      <article className="seo-report-panel seo-report-dashboard-chart"><div className="seo-report-panel-heading"><div><h3>Mobile Core Web Vitals trend</h3><p>Poor URL count over the supplied reporting window</p></div><span className="seo-report-chart-badge">{report.technical.cwv.days} observations</span></div><CwvTrend /></article>
      <article className="seo-report-panel seo-report-device-panel"><div className="seo-report-panel-heading"><div><h3>Search visibility by device</h3><p>Impressions and clicks from the export</p></div></div>
        {devices.length ? <div className="seo-report-device-bars">{devices.map((device) => <div className="seo-report-device-row" key={device.value}><div className="seo-report-device-meta"><strong>{device.value}</strong><span>{format(device.impressions)} impressions · {format(device.clicks)} clicks</span></div><div className="seo-report-device-track"><i style={{ width: `${Math.max(2, device.impressions / maxImpressions * 100)}%` }} /></div></div>)}</div> : <p className="seo-report-empty">Data unavailable: the Search Console device export has no rows.</p>}
        <p className="seo-report-source">Source: Devices.csv · retrieved {report.as_of}. Export totals are kept separate from query and page totals.</p>
      </article>
    </div>

    <div className="seo-report-dashboard-grid seo-report-dashboard-lower">
      <article className="seo-report-panel"><div className="seo-report-panel-heading"><div><h3>Engineering task status</h3><p>Actual Examtice organization tasks, when available</p></div><Link href="/workspace">Open workspace</Link></div>
        {engineering.state === 'ready' ? <>
          <p className="seo-report-task-total">{format(totalTasks)} <span>recorded Engineering tasks</span></p>
          <div className="seo-report-status-list">{statusOrder.map((status) => {
            const count = engineering.counts[status] ?? 0;
            const ratio = totalTasks ? count / totalTasks * 100 : 0;
            return <div key={status}><div className="seo-report-status-meta"><span>{status}</span><strong>{format(count)}</strong></div><div className="seo-report-device-track"><i style={{ width: `${ratio}%` }} /></div></div>;
          })}</div>
          {engineering.recent.length ? <ul className="seo-report-recent-tasks">{engineering.recent.slice(0, 4).map((task) => <li key={task.id}><span>{task.title}</span><small>{task.status} · {formatDate(task.created_at)}</small></li>)}</ul> : <p className="seo-report-empty">No Engineering tasks have been recorded for this organization yet.</p>}
        </> : <p className="seo-report-empty">{engineering.state === 'restricted' ? 'Sign in with Super Admin and Engineering admin access to view workspace task data.' : 'Data unavailable: the Engineering task store could not be read.'}</p>}
      </article>

      <article className="seo-report-panel seo-report-next-action"><div className="seo-report-panel-heading"><div><p className="seo-report-eyebrow">Evidence-backed next action</p><h3>Validate the exam page canonical</h3></div><span className="seo-report-priority">P1 · Verify first</span></div>
        <p>The one-time crawl found a 200 response whose canonical points to a different slug. Confirm the route and exam record before changing production metadata.</p>
        <p className="seo-report-source">Crawl of 12 pages · {report.live_crawl?.retrieved_at ?? 'crawl date unavailable'} · raw HTML only; JavaScript was not rendered.</p>
        <ImplementationTask canCreate={canCreateTask} />
      </article>
    </div>

    <div className="seo-report-dashboard-footer">Figures are observations from the supplied Search Console exports and saved crawl. The task panel reads current Engineering tasks only when the signed-in Super Admin is also an Engineering administrator. Revenue, signup and agent throughput are not included without a connected source.</div>
  </section>;
}
