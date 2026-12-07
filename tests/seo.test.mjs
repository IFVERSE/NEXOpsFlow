import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { checkLinkGraph, checkPage, releaseChecklist } from '../scripts/seo-release-checklist.mjs';

const packageDirectory = new URL('../nextjs/', import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.startsWith(packageDirectory)) {
      if (specifier === 'next/navigation') return nextResolve('next/navigation.js', context);
      if (specifier.startsWith('./')) {
        const candidate = new URL(`${specifier}.ts`, context.parentURL);
        if (existsSync(fileURLToPath(candidate))) return nextResolve(candidate.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { buildMetadata, publicPageCopy, breadcrumbJsonLd } = await import('../nextjs/examtice-seo.ts');
const { examPaths, seoRedirect, slugCollisions } = await import('../nextjs/routing.ts');
const { approvedPaths, llmsText, reconcileRoutes, sitemapDiff, sitemapIndex } = await import('../nextjs/discovery.ts');
const { requireRecord } = await import('../nextjs/require-record.ts');
const { seoEvent } = await import('../nextjs/analytics.ts');
const { schema, serializeSchema } = await import('../nextjs/schema.ts');
const { default: sitemap } = await import('../nextjs/sitemap.ts');
const { default: robots } = await import('../nextjs/robots.ts');

const origin = 'https://www.examtice.com';
const canonical = origin + '/';

test('starter metadata is unique and all paths have self-referencing canonicals', () => {
  const entries = Object.entries(publicPageCopy);
  const metadata = entries.map(([path, [title, description]]) => buildMetadata(path, title, description));
  assert.deepEqual(new Set(metadata.map((item) => item.alternates.canonical)), new Set(sitemap().map(({ url }) => url)));
  assert.equal(new Set(metadata.map((item) => item.title.absolute)).size, entries.length);
  assert.equal(new Set(metadata.map((item) => item.description)).size, entries.length);
  assert.equal(buildMetadata('/', 'Home', 'Home description', false).robots.index, false);
  assert.throws(() => buildMetadata('//elsewhere.example/', 'T', 'D'));
  assert.throws(() => buildMetadata('/?', 'T', 'D'));
});

test('preferred host and approved legacy slugs redirect in a single 301, preserving the query', () => {
  const path = '/exams/6a03134b46e9a202c00bd461';
  const destination = '/exams/jamb-utme';
  const response = seoRedirect(new Request(`https://examtice.com${path}?a=1&a=2`), new Set([destination]));
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('location'), origin + destination + '?a=1&a=2');
  assert.equal(seoRedirect(new Request(origin + path), new Set()), undefined);
  assert.equal(seoRedirect(new Request('https://examtice.com/%2Fprivate'), new Set()).headers.get('location'), origin + '/%2Fprivate');
  assert.equal(seoRedirect(new Request('https://examtice.com/api', { method: 'POST' }), new Set()), undefined);
  assert.throws(() => requireRecord(null), /NEXT_HTTP_ERROR_FALLBACK;404/);
  assert.deepEqual(requireRecord({ id: 1 }), { id: 1 });
});

test('route discovery, robots, approved sitemap snapshots and llms output', async () => {
  assert.deepEqual(examPaths('JAMB UTME', 'Chemistry', 'Mole concept'), {
    examPath: '/exams/jamb-utme', subjectPath: '/exams/jamb-utme/chemistry',
    topicPath: '/exams/jamb-utme/chemistry/mole-concept', practicePath: '/exams/jamb-utme/chemistry/practice',
  });
  assert.equal(slugCollisions(['JAMB UTME', 'JAMB-UTME']).length, 1);
  assert.throws(() => examPaths('JAMB', 'Chemistry', 'Practice'));
  const row = { path: '/', approved: true, indexable: true, signedOutAccessible: true };
  const pages = [row, { ...row, path: '/dashboard' }, { ...row, path: '/pending', approved: false }];
  assert.deepEqual(approvedPaths(pages), ['/']);
  assert.deepEqual(sitemapDiff(['/', '/old'], ['/', '/new']), { added: ['/new'], removed: ['/old'] });
  assert.deepEqual(reconcileRoutes(['/'], ['/'], ['/']).metadata, { added: [], removed: [] });
  assert.match(await sitemapIndex(['/sitemaps/core.xml']).text(), /<sitemapindex.*www\.examtice\.com\/sitemaps\/core\.xml/);
  assert.match(llmsText('Examtice', 'Exam preparation', pages, new Map([['/', 'Home']])), /\[Home\]/);
  assert.equal(robots().sitemap, origin + '/sitemap.xml');
  assert.ok(robots().rules.disallow.includes('/dashboard/'));
});

test('SEO events validate approved IDs and discard extra attributes', () => {
  const catalogue = new Map([['jamb-utme', new Set(['chemistry'])]]);
  const context = { exam: 'jamb-utme', subject: 'chemistry', landingPageType: 'exam', source: 'organic', email: 'unused' };
  assert.deepEqual(seoEvent('practice_start', context, catalogue), {
    event: 'practice_start', exam: 'jamb-utme', subject: 'chemistry', landing_page_type: 'exam', source: 'organic',
  });
  assert.throws(() => seoEvent('practice_start', { ...context, subject: 'invalid' }, catalogue));
  assert.throws(() => seoEvent('practice_start', { ...context, source: 'invalid' }, catalogue));
});

const html = `<!doctype html><html><head><title>Examtice</title>
  <meta name="description" content="Exam prep"><meta property="og:title" content="Examtice">
  <meta property="og:description" content="Exam prep"><meta property="og:url" content="${canonical}">
  <meta name="twitter:card" content="summary"><link rel="canonical" href="${canonical}">
  </head><body><main><h1>Examtice</h1><h2>Exam preparation</h2><a href="/exams">Browse exams</a></main>
  <script type="application/ld+json">${serializeSchema(schema.organization('Examtice'))}</script></body></html>`;
const page = { url: canonical, status: 200, html };

test('release checks initial HTML, heading order, visible schema, and incomplete evidence', () => {
  assert.ok(Object.values(checkPage(page).checks).every(Boolean));
  const invalid = html.replace('h2>', 'h3>').replace('/h2>', '/h3>').replace('"name":"Examtice"', '"name":"Invented"');
  assert.equal(checkPage({ ...page, html: invalid }).checks.headings, false);
  assert.equal(checkPage({ ...page, html: invalid }).checks.structuredData, false);
  assert.equal(checkPage({ ...page, robotsHeader: 'noindex' }).checks.indexable, false);
  const result = releaseChecklist([page]);
  assert.equal(result.length, 14);
  assert.equal(result.find(({ id }) => id === 'analytics').status, 'pending');
  assert.match(breadcrumbJsonLd([{ name: 'Home', path: '/' }, { name: '</script>', path: '/exams' }]), /\\u003c/);
});

test('link graph reports broken links and pages unreachable from the homepage', () => {
  const unlinked = { ...page, url: origin + '/guide' };
  const graph = checkLinkGraph([page, unlinked], new Map([[origin + '/exams', 404]]));
  assert.deepEqual(graph.orphaned, [unlinked.url]);
  assert.equal(graph.broken.length, 2);
});
