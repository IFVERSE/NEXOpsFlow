const phases = {
  audit: {
    title: 'Technical audit', status: 'Baseline verified', done: true,
    overview: 'Fetch the public sitemap and inspect each page’s response, canonical, indexing directives and initial HTML.',
    input: 'Production sitemap, public HTML, robots.txt and Search Console issue examples.',
    result: '17 public URLs returned HTTP 200. All 17 lacked a canonical and H1 in initial HTML.',
    check: 'Expand the Python audit to crawl sitemap indexes, evaluate robots rules, classify URL health and compare rendered mobile pages.'
  },
  inventory: {
    title: 'Centralised content inventory', status: 'Database access required',
    overview: 'Create one inventory of exams, subjects, topics, subtopics, collections, question years, articles and guides.',
    input: 'The production database or an approved read-only catalog export.',
    result: 'A starter inventory has 109 routes. The proposed database inventory will include record IDs, slugs, publication and indexability status.',
    check: 'Reconcile the inventory against live records and verify which samples are approved for public use.'
  },
  render: {
    title: 'Dynamic Next.js SEO', status: 'Helpers prepared',
    overview: 'Reuse route metadata helpers across eligible exam, subject, topic and article pages. Render useful content and navigation on the server.',
    input: 'Existing Next.js application, approved catalog records and production route structure.',
    result: 'The package includes a metadata helper and a sitemap route. Production integration is pending.',
    check: 'Verify one self-referencing canonical, correct metadata and sharing previews, visible headings in initial HTML, permanent redirects and genuine 404s.'
  },
  draft: {
    title: 'AI-assisted content drafting', status: 'Proposed',
    overview: 'Draft metadata, outlines, FAQs and internal-link suggestions from the inventory and approved sources.',
    input: 'Verified academic facts, approved sources, keyword data and an approved model provider.',
    result: 'A proposed review queue with fact checking, similarity checks and editorial approval before substantive content is published.',
    check: 'Require verified sources for eligibility, deadlines and subject combinations. Reject thin or repetitive pages.'
  },
  answers: {
    title: 'Structured data and AEO', status: 'Proposed',
    overview: 'Add page-appropriate JSON-LD and concise answers to common preparation questions.',
    input: 'Visible page content, published author details and verified exam facts.',
    result: 'Website and organisation entities, breadcrumbs, article markup and answer-first sections where appropriate.',
    check: 'Check structured data against visible content and test eligible pages with Google’s Rich Results Test.'
  },
  discovery: {
    title: 'Sitemaps and discovery', status: 'Static baseline verified', done: true,
    overview: 'Generate sitemap entries as eligible resources are published, using accurate modification dates where available.',
    input: 'Public canonical URLs, publication rules and verified content timestamps.',
    result: 'The production XML matched all 17 local URLs. Automated catalog-based sitemaps are planned.',
    check: 'Exclude private, redirected and noindex pages. Validate XML, split large sets and track the submitted sitemap in Search Console and Bing.'
  },
  experience: {
    title: 'Performance and user experience', status: 'Mobile verification pending',
    overview: 'Improve accessibility, mobile layouts, images, rendering and links between exams, subjects, topics and guides.',
    input: 'Mobile browser tests, rendered HTML and available real-user performance data.',
    result: 'The audit identified missing initial HTML content. Google’s mobile PageSpeed API returned HTTP 429 during the baseline.',
    check: 'Verify keyboard access, linked navigation and mobile layouts. Review LCP, INP and CLS with representative field data when available.'
  },
  monitor: {
    title: 'Monitoring and growth analytics', status: 'Integration proposed',
    overview: 'Combine search visibility and product outcomes for a weekly operational review and monthly report.',
    input: 'Search Console, GA4, Bing Webmaster Tools and Examtice backend analytics.',
    result: 'Track URL health, indexing, impressions, clicks, organic registrations, practice activity and subscriptions.',
    check: 'Validate access and metric definitions. Record a baseline before reporting trends or conversion changes.'
  }
};

const select = document.querySelector('#phase-select');
const layers = document.querySelectorAll('[data-phase]');
const details = document.querySelector('#phase-details');
const stack = document.querySelector('#stack');
let angle = -22;
let zoom = 1;

function showPhase(key) {
  const phase = phases[key];
  select.value = key;
  for (const layer of layers) {
    layer.setAttribute('aria-pressed', String(layer.dataset.phase === key));
  }

  const badge = document.createElement('span');
  badge.className = phase.done ? 'badge done' : 'badge pending';
  badge.textContent = phase.status;
  const title = document.createElement('h3');
  title.textContent = phase.title;
  const overview = document.createElement('p');
  overview.textContent = phase.overview;
  const checks = document.createElement('dl');
  for (const [label, value] of [
    ['Inputs', phase.input],
    ['Output and current evidence', phase.result],
    ['Acceptance check', phase.check]
  ]) {
    const term = document.createElement('dt');
    term.textContent = label;
    const description = document.createElement('dd');
    description.textContent = value;
    checks.append(term, description);
  }
  details.replaceChildren(badge, title, overview, checks);
}

select.addEventListener('change', () => showPhase(select.value));
for (const layer of layers) {
  layer.addEventListener('click', () => showPhase(layer.dataset.phase));
}
for (const control of document.querySelectorAll('[data-view]')) {
  control.addEventListener('click', () => {
    switch (control.dataset.view) {
      case 'left': angle = Math.max(-48, angle - 12); break;
      case 'right': angle = Math.min(48, angle + 12); break;
      case 'out': zoom = Math.max(0.75, zoom - 0.12); break;
      case 'in': zoom = Math.min(1.12, zoom + 0.12); break;
      case 'reset': angle = -22; zoom = 1; break;
    }
    stack.style.setProperty('--angle', angle + 'deg');
    stack.style.setProperty('--zoom', zoom);
  });
}
showPhase(select.value);
