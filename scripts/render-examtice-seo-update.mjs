import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = process.cwd();
const privateDir = path.join(root, '.private', 'examtice-2026-12-25');
const jsonPath = path.resolve(process.argv[2] || path.join(privateDir, 'report.json'));
const outputDir = path.resolve(process.argv[3] || privateDir);
if (outputDir === root || outputDir.startsWith(`${root}${path.sep}`) && !outputDir.startsWith(`${privateDir}${path.sep}`)) {
  throw new Error('Report outputs must stay in the ignored .private folder or outside this repository.');
}
const htmlPath = path.join(outputDir, 'report.html');
const pdfPath = path.join(outputDir, 'report.pdf');
await (await import('node:fs/promises')).mkdir(outputDir, { recursive: true });
const report = JSON.parse(await readFile(jsonPath, 'utf8'));
const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const list = (items) => `<ol>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ol>`;
const issues = report.issues.map((issue) => `<article class="issue"><p class="priority">${esc(issue.priority)}</p><h2>${esc(issue.title)}</h2><p class="source">${esc(issue.source)} · ${esc(issue.evidence)}</p><p>${esc(issue.interpretation)}</p><h3>Proposed method</h3>${list(issue.proposed_fix)}<p class="gate"><strong>Approval gate:</strong> ${esc(issue.approval_gate)}</p></article>`).join('');
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(report.title)}</title><style>
*{box-sizing:border-box}body{margin:0;background:#f2f5f8;color:#17232b;font:14px/1.58 Arial,sans-serif}main{max-width:940px;margin:auto;padding:30px}.hero,.panel,.issue,.notice{background:#fff;border:1px solid #d8e0e7;border-radius:16px;padding:22px;margin:14px 0}.hero{background:linear-gradient(135deg,#182239,#25345c);color:#f8f9ff}.eyebrow,.priority{color:#6651c9;font-size:11px;font-weight:bold;letter-spacing:.1em;text-transform:uppercase}.hero .eyebrow{color:#c7bbff}.hero h1{font-size:34px;line-height:1.1;margin:8px 0}.status{display:inline-block;border:1px solid #ffffff55;border-radius:20px;padding:5px 10px}.notice{border-color:#dbad57;background:#fff9e9}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.metric{padding:14px;border:1px solid #d8e0e7;border-radius:12px;background:#fff}.metric strong{display:block;font-size:24px}.metric small,.source{color:#596875}.twocol{display:grid;grid-template-columns:1fr 1fr;gap:12px}.issue{break-inside:avoid}.gate{padding:10px;background:#f5f2ff;border-left:3px solid #6651c9}h2{font-size:20px;margin:5px 0}h3{font-size:15px;margin-bottom:4px}li{margin:4px 0}.footer{border-top:1px solid #ccd5df;margin-top:25px;padding-top:12px;color:#596875;font-size:11px}@media(max-width:650px){main{padding:15px}.metrics{grid-template-columns:1fr 1fr}.twocol{grid-template-columns:1fr}}@media print{body{background:white}main{padding:0}.hero,.panel,.issue,.notice,.metric{box-shadow:none;break-inside:avoid}.issue{margin:9px 0}.metrics{grid-template-columns:repeat(4,1fr)}a{color:inherit}}
</style></head><body><main>
<header class="hero"><p class="eyebrow">Examtice · Search visibility and technical review</p><h1>${esc(report.title)}</h1><p>Evidence snapshot ${esc(report.as_of)} · ${esc(report.property)}</p><span class="status">${esc(report.status)}</span></header>
<aside class="notice"><strong>Period check:</strong> ${esc(report.period_notice)}<p>${esc(report.evidence_period)}</p></aside>
<section class="metrics" aria-label="Export metrics"><div class="metric"><small>Query rows</small><strong>1,000</strong><small>24 clicks · 2,733 impressions</small></div><div class="metric"><small>CTR</small><strong>0.88%</strong><small>Weighted position 29.496</small></div><div class="metric"><small>Duplicate canonical</small><strong>5 pages</strong><small>Validation not started</small></div><div class="metric"><small>Discovered, not indexed</small><strong>4 pages</strong><small>URL-level reason unavailable</small></div></section>
<section class="panel"><h2>Performance and scope</h2><div class="twocol"><div><h3>Queries.csv</h3><p>After excluding 3 queries longer than 256 characters: 997 eligible rows, 2,726 impressions, 7 queries in positions 4–15 with at least 30 impressions, and 5 of those below 1% CTR. The deterministic analyzer returned 13 suggestions; these are not predicted gains.</p></div><div><h3>Devices.csv</h3><p>13 clicks and 727 impressions: mobile 10 / 618, desktop 2 / 103, tablet 1 / 6. Its Discover / Last 7 days filter differs from query totals. Do not combine the exports.</p></div></div><p>${esc(report.performance.trend.note)}</p><p>Latest linking pages sample: 172. Target-page exports show 6 dev URLs / 162 links and 3 apex URLs / 35 links. They are uploaded counts, not live crawl measurements.</p></section>
<section><h2>Issues and proposed solutions</h2>${issues}</section>
<section class="panel"><h2>Implementation summary and approval path</h2>${list(report.approval_workflow)}<p><strong>Team access:</strong> ${esc(report.team_workflow.review)} ${esc(report.team_workflow.search_console)}</p><p><strong>Comparison:</strong> ${esc(report.team_workflow.comparison)}</p></section>
<section class="panel"><h2>Method and unavailable evidence</h2>${list(report.method)}<ul>${report.unavailable.map((item) => `<li>${esc(item)}</li>`).join('')}</ul><p>Empty exports: ${esc(report.empty_exports.join(', '))}. Empty means no data in that export, not zero performance.</p></section>
<footer class="footer">Generated from the supplied Search Console export set. Recommendations are drafts. No change was made to examtice.com. The requested 2025 period requires separate 2025 exports.</footer>
</main></body></html>`;
await writeFile(htmlPath, html, 'utf8');
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1600 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
  await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: true,
    headerTemplate: '<div style="font-size:8px;width:100%;padding:0 16mm;color:#52617a">Examtice · Evidence Review</div>',
    footerTemplate: `<div style="font-size:8px;width:100%;padding:0 16mm;color:#52617a;display:flex;justify-content:space-between"><span>Export snapshot · ${esc(report.as_of)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    margin: { top: '20mm', right: '16mm', bottom: '20mm', left: '16mm' } });
} finally { await browser.close(); }
process.stdout.write(`Generated HTML and PDF for ${report.report_id}.\n`);
