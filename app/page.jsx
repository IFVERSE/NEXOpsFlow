import { Blueprint, Roadmap, RouteExplorer } from './explorers';

import { GrowthJourney } from './growth-journey';

const evidence = [
  ['01', 'Built', 'The SEO toolkit', 'A production sitemap, robots directives, a site summary, a Python URL audit, and Next.js helpers for metadata, breadcrumbs and redirects.'],
  ['02', 'Tested', 'The public URL baseline', 'All 17 sitemap URLs returned HTTP 200 in the audit. The local checker matched the sitemap against the metadata list and the 109-route starter inventory.'],
  ['03', 'Fixed', 'The preview homepage', 'The earlier Vercel root 404 was resolved. The preview served the landing page, crawl files and audit download with a noindex header.'],
  ['04', 'Pending', 'Production integration', 'The audited pages had missing canonicals and headings in initial HTML. The exam directory measured 8.01 s LCP in one mobile lab run. Production changes need the Examtice app and a staging release.'],
];

export default function Page() {
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="site-header wrap">
        <a className="brand" href="#main"><span className="brand-icon" aria-hidden="true"><i/><i/><i/></span>Examtice<span> / SEO preview</span></a>
        <nav aria-label="Main navigation">
          <a href="#roadmap">Roadmap</a>
          <a href="#site-structure">Site structure</a>
          <a href="#organic-growth">Organic growth</a>
          <a href="#implementation">Implementation</a>
        </nav>
        <a className="top-link" href="#handoff">Supervisor handoff <span aria-hidden="true">↗</span></a>
      </header>

      <main id="main" className="wrap">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow"><span/> THE EXAMTICE SEARCH BLUEPRINT</p>
            <h1 id="hero-title">From exam content<br className="desktop-break"/> to <em>Google Search.</em></h1>
            <p className="lede">See how questions, practice and exams become pages students can find. Explore the plan, check what’s ready, and see where the production team comes in.</p>
            <div className="hero-actions">
              <a className="primary" href="#roadmap">Explore the roadmap <span aria-hidden="true">↗</span></a>
              <a className="text-link" href="#implementation">View implementation</a>
            </div>
          </div>
          <Blueprint/>
        </section>

        <dl className="metric-strip" aria-label="Baseline audit evidence">
          <div><dd>17</dd><dt>Public URLs audited</dt></div>
          <div><dd>109</dd><dt>Starter inventory routes</dt></div>
          <div><dd>8.01<span> s</span></dd><dt>Exam directory LCP <small>Mobile lab test</small></dt></div>
          <div><dd className="metric-word"><span/> Pending</dd><dt>Production integration</dt></div>
        </dl>

        <section id="roadmap" className="section">
          <div className="section-head"><div><p className="eyebrow"><span/> THE ROADMAP</p><h2>How a page gets found</h2></div><p>Follow the journey from checking the site to publishing pages students can use and measuring their reach.</p></div>
          <Roadmap/>
        </section>

        <section id="site-structure" className="section">
          <div className="section-head"><div><p className="eyebrow"><span/> URL ARCHITECTURE</p><h2>One clear path to practice</h2></div><p>Choose an exam and a page type to see how descriptive addresses, breadcrumbs and links fit together.</p></div>
          <RouteExplorer/>
        </section>

        <section id="organic-growth" className="section" aria-labelledby="growth-title">
          <div className="section-head">
            <div><p className="eyebrow"><span/> ORGANIC GROWTH AND LEAD CONVERSION</p><h2 id="growth-title">From search to registration</h2></div>
            <p>Start with one complete JAMB journey. See what each step gives the student and what Examtice can measure.</p>
          </div>
          <GrowthJourney/>
          <div className="growth-decisions">
            <article><h3>Impressions without clicks</h3><p>Compare the page title and description with the queries students use. Make the result specific to the exam or subject.</p></article>
            <article><h3>Clicks without practice starts</h3><p>Improve the public sample and make the practice button easy to find on mobile.</p></article>
            <article><h3>Starts without registrations</h3><p>Check where students leave registration and verify they can return to practice after signing up.</p></article>
          </div>
          <p className="growth-next"><strong>When to expand</strong> Use Search Console and product analytics to review the JAMB journey. Apply what works to WAEC and NECO once their subjects, questions and public samples are verified.</p>
        </section>

        <section id="implementation" className="section">
          <div className="section-head"><div><p className="eyebrow"><span/> IMPLEMENTATION</p><h2>What’s ready for review</h2></div><p>Verified results and remaining production work, based on the 4 December 2026 audit.</p></div>
          <div className="evidence-grid">
            {evidence.map(([id, state, title, detail]) => (
              <article className="evidence-card" key={id}><span className={'badge ' + (state === 'Pending' ? 'pending' : '')}>{state}</span><h3>{title}</h3><p>{detail}</p></article>
            ))}
          </div>
        </section>

        <section id="handoff" className="handoff section">
          <div><p className="eyebrow"><span/> SUPERVISOR HANDOFF</p><h2>Review the evidence</h2><p>Start with the implementation report. Production rollout needs the Examtice Next.js source, a read-only catalog and staging access.</p>
            <a className="primary" href="https://github.com/IFVERSE/EXAMTICE-SEO-SETUP/blob/main/IMPLEMENTATION-REPORT.md">Read the implementation report</a>
          </div>
          <ul className="files">
            <li><a href="/examtice_audit.csv" download><strong>URL audit</strong><span>CSV ↓</span></a></li>
            <li><a href="/sitemap.xml"><strong>Production sitemap copy</strong><span>XML ↗</span></a></li>
            <li><a href="/robots.txt"><strong>Robots directives</strong><span>TXT ↗</span></a></li>
            <li><a href="/llms.txt"><strong>Site summary</strong><span>TXT ↗</span></a></li>
          </ul>
        </section>
      </main>
      <footer className="wrap footer"><strong>Examtice</strong><span>SEO · AEO · GEO</span><a href="#main">Back to top ↑</a></footer>
    </>
  );
}
