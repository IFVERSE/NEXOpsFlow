import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const [htmlPath, pdfPath] = process.argv.slice(2);
if (!htmlPath || !pdfPath) throw new Error('Usage: node scripts/print-report-pdf.mjs <report.html> <report.pdf>');
const reportPath = path.resolve(path.dirname(htmlPath), 'examtice-seo-report.json');
const { retrieved_at: retrievedAt } = JSON.parse(await (await import('node:fs/promises')).readFile(reportPath, 'utf8'));

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1600 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(path.resolve(htmlPath)).href, { waitUntil: 'load' });
  await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: true,
    headerTemplate: '<div style="font-size:8px;width:100%;padding:0 16mm;color:#526964">Examtice · SEO & Growth Review</div>',
    footerTemplate: `<div style="font-size:8px;width:100%;padding:0 16mm;color:#526964;display:flex;justify-content:space-between"><span>Evidence retrieved · ${retrievedAt}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    margin: { top: '22mm', right: '16mm', bottom: '22mm', left: '16mm' } });
} finally {
  await browser.close();
}
