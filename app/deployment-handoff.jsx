const repository = 'https://github.com/IFVERSE/EXAMTICE-SEO-SETUP';

const stages = [
  {
    title: 'Inspect and validate the package',
    owner: 'Development',
    check: 'Locate the SEO handlers in the production app, run the package checker, and review the audit findings.',
    files: [
      ['README.md#start-here', 'Start here and choose the files to copy'],
      ['verify-seo.ps1', 'Package verification script'],
      ['audits/2026-12-07-production.csv', 'December 7 signed-out re-audit'],
      ['examtice_audit.csv', 'December 4 audit baseline'],
    ],
  },
  {
    title: 'Verify the catalog and public access',
    owner: 'Development + Content',
    check: 'Reconcile route IDs and proposed slugs with the approved catalog. Confirm signed-out access and publishing rights for question samples.',
    files: [['route-inventory.csv', 'Starter routes, proposed URLs, and observed issues']],
  },
  {
    title: 'Confirm the preferred host',
    owner: 'Development',
    check: 'Check that the apex redirects permanently to www.examtice.com and preserves the path and query. Review sign-in and payment callbacks before host changes.',
    files: [['README.md#verify-signed-out-after-deployment', '301 status and Location verification']],
  },
  {
    title: 'Render public pages and add metadata',
    owner: 'Development',
    check: 'Inspect signed-out HTML in staging for a useful H1, page content, links, and a self-referencing canonical.',
    files: [
      ['README.md#implement-the-jamb-pilot-in-staging', 'JAMB pilot staging steps'],
      ['nextjs/examtice-seo.ts', 'JAMB pilot metadata, heading, and route helpers'],
    ],
  },
  {
    title: 'Fix redirects and missing pages',
    owner: 'Development',
    check: 'Verify replacement URLs before adding redirects. Confirm that missing exams return HTTP 404 in staging.',
    files: [
      ['README.md#return-http-404-for-a-missing-exam', 'Integrate and verify a real 404'],
      ['nextjs/require-record.ts', 'Guard the server lookup before streaming'],
      ['nextjs/routing.ts', '301 helper for approved slug migrations'],
      ['route-inventory.csv', 'Route status and migration notes'],
    ],
  },
  {
    title: 'Align the sitemap and crawler instructions',
    owner: 'Development',
    check: 'Serve one XML sitemap of public canonical URLs. Confirm that the Cloudflare-served robots response points to it.',
    files: [
      ['nextjs/sitemap.ts', 'Next.js sitemap generator'],
      ['nextjs/approved-sitemap.ts', 'Reviewed URL snapshot'],
      ['nextjs/robots.ts', 'Robots route and sitemap directive'],
      ['README.md#publish-the-sitemap-directive', 'Deploy and confirm the directive through Cloudflare'],
    ],
  },
  {
    title: 'Validate staging and release',
    owner: 'Development + SEO',
    check: 'Run the production app’s build and tests, complete the staging checklist, and repeat signed-out checks after release.',
    files: [
      ['README.md#release-checklist', 'Staging checks and expected evidence'],
      ['scripts/release.production.json', 'Release manifest to adapt for staging'],
      ['README.md#deployment-and-rollback', 'Deployment, verification and rollback'],
    ],
  },
  {
    title: 'Confirm discovery and measure results',
    owner: 'SEO + Product',
    check: 'Confirm sitemap submission and inspect priority URLs in Search Console. Verify analytics from landing page through practice, registration, and purchase.',
    files: [
      ['README.md#search-console', 'Search Console workflow'],
      ['README.md#examtice-seo-goal', 'JAMB growth goal and measurement baseline'],
      ['SEO-SKILLS-PLAN.md', '30-day sprint and 32 skill workflows'],
      ['README.md#conversion-scorecard', 'Conversion measurement'],
      ['2027-marketing-calendar.md', 'Proposed publishing and campaign schedule'],
    ],
  },
];

export function DeploymentHandoff() {
  return (
    <section id="handoff" className="deployment section" aria-labelledby="deployment-title">
      <header className="deployment-header">
        <div>
          <p className="eyebrow"><span/> SUPERVISOR HANDOFF</p>
          <h2 id="deployment-title">Examtice SEO deployment</h2>
          <p>Review the files in implementation order. Production integration is pending and requires the Examtice app repository, an approved catalog, and staging access.</p>
        </div>
        <a className="primary" href={`${repository}/blob/main/README.md#start-here`}>Open implementation guide <span aria-hidden="true">↗</span></a>
      </header>
      <ol className="deployment-stages">
        {stages.map(({ title, owner, check, files }, index) => (
          <li key={title}>
            <details open={index === 0}>
              <summary>
                <span className="deployment-number"> {String(index + 1).padStart(2, '0')}</span>
                <span>{title}<small>{owner}</small></span>
              </summary>
              <div className="deployment-content">
                <p><strong>Verify</strong> {check}</p>
                <ul className="deployment-files">
                  {files.map(([path, description]) => (
                    <li key={path}>
                      <a href={`${repository}/blob/main/${path}`}>
                        <span><strong>{description}</strong><code>{path.split('#')[0]}</code></span>
                        <span aria-hidden="true">↗</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}
