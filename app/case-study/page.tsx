import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, CheckCircle2, ClipboardList, FileCode2 } from 'lucide-react';
import { PRODUCT_NAME } from '../../platform/catalog';

const repository = 'https://github.com/IFVERSE/EXAMTICE-SEO-SETUP/blob/main';
const handoff = [
  { title: 'Review audit evidence', description: 'Read the original and repeat audits for the 17 starter URLs.', path: 'audits/2026-12-07-production.csv', Icon: ClipboardList },
  { title: 'Apply the production fixes', description: 'Merge the approved sitemap directive and handle confirmed catalogue misses before streaming.', path: 'README.md#production-fixes-for-robotstxt-and-soft-404s', Icon: FileCode2 },
  { title: 'Verify the release', description: 'Check staging responses, then verify the public host through Cloudflare.', path: 'README.md#release-checklist', Icon: CheckCircle2 },
];

export const metadata = {
  title: 'Examtice SEO case study',
  description: 'Audit evidence and production handoff for the Examtice implementation.',
};

export default function CaseStudy() {
  return <div className="ops ops-case">
    <header className="ops-case-top"><Link href="/"><ArrowLeft /> {PRODUCT_NAME}</Link></header>
    <main className="ops-content">
      <header className="ops-page-head"><div>
        <h1>Examtice SEO case study</h1>
        <p>The first implementation of {PRODUCT_NAME} at IRIS Tech and Media LTD.</p>
      </div></header>
      <section className="ops-panel" aria-labelledby="case-findings">
        <header><div><h2 id="case-findings">Signed-out audit findings</h2><p>Production re-audit on 7 December 2026</p></div></header>
        <dl className="ops-case-findings">
          <div><dt>Initial HTML</dt><dd>17 of 17 starter URLs returned HTTP 200. The auditor found zero canonicals and H1s.</dd></div>
          <div><dt>Crawler response</dt><dd>The public robots file omitted the sitemap directive.</dd></div>
          <div><dt>Missing exam</dt><dd>The tested missing exam returned HTTP 200 with an “Exam Not Found” title.</dd></div>
          <div><dt>Preferred host</dt><dd>The tested apex 301 preserved its path and query.</dd></div>
        </dl>
        <p className="ops-note">The exam directory’s 8.01 s LCP comes from one mobile lab run on 4 December 2026.</p>
      </section>
      <section className="ops-panel" id="handoff" aria-labelledby="case-handoff">
        <header><div><h2 id="case-handoff">Supervisor handoff</h2>
          <p>Production implementation requires access to the Examtice app, its catalogue, and staging.</p></div></header>
        <div className="ops-workspaces">
          {handoff.map(({ title, description, path, Icon }) =>
            <a className="ops-workspace" key={title} href={`${repository}/${path}`}>
              <span className="ops-tile"><Icon /></span><ArrowUpRight className="ops-workspace-arrow" />
              <strong>{title}</strong><p>{description}</p>
            </a>)}
        </div>
      </section>
    </main>
  </div>;
}
