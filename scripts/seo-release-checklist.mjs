import { parse } from 'parse5';

const normal = (text) => text.replace(/\s+/g, ' ').trim();
const includesNoindex = (text) => /\b(?:noindex|none)\b/i.test(text);

function inspect(html, url) {
  const page = { headings: [], schema: [], links: [], canonicals: [], meta: Object.create(null), title: '', main: '', mainCount: 0 };
  function content(node) {
    if (node.nodeName === '#text') return node.value;
    if (['script', 'style', 'template', 'noscript'].includes(node.tagName) ||
      node.attrs?.some(({ name, value }) => name === 'hidden' || (name === 'aria-hidden' && value === 'true'))) return '';
    return (node.childNodes ?? []).map(content).join(' ');
  }
  function visit(node, inMain = false) {
    const tag = node.tagName;
    const a = Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]));
    if ('hidden' in a || a['aria-hidden'] === 'true') return;
    if (tag === 'title') page.title = normal(content(node));
    if (tag === 'meta' && (a.name || a.property)) {
      const key = (a.name || a.property).toLowerCase();
      page.meta[key] = [page.meta[key], a.content].filter(Boolean).join(', ');
    }
    if (tag === 'link' && a.rel?.toLowerCase().split(/\s+/).includes('canonical')) page.canonicals.push(a.href);
    if (/^h[1-6]$/.test(tag)) page.headings.push([Number(tag[1]), normal(content(node))]);
    if (tag === 'main') {
      page.mainCount++;
      page.main = normal(content(node));
    }
    if (tag === 'a' && a.href && !a.href.startsWith('#')) {
      try {
        const target = new URL(a.href, url);
        if (target.origin === new URL(url).origin) {
          target.hash = '';
          page.links.push({ url: target.href, inMain });
        }
      } catch {
        page.links.push({ url: null, inMain });
      }
    }
    if (tag === 'script' && a.type === 'application/ld+json') {
      try { page.schema.push(JSON.parse(node.childNodes?.[0]?.value ?? '')); }
      catch { page.schema.push(null); }
    }
    for (const child of node.childNodes ?? []) visit(child, inMain || tag === 'main');
  }
  const document = parse(html);
  visit(document);
  return { ...page, visibleText: normal(content(document.childNodes.find((node) => node.tagName === 'html')
    ?.childNodes.find((node) => node.tagName === 'body') ?? {})) };
}

function schemaIsValid(node, visibleText, inheritedContext = false) {
  if (Array.isArray(node)) return node.length > 0 && node.every((item) => schemaIsValid(item, visibleText, inheritedContext));
  if (!node || typeof node !== 'object') return false;
  const context = inheritedContext || node['@context'] === 'https://schema.org';
  if (!context) return false;
  if (node['@graph']) return schemaIsValid(node['@graph'], visibleText, context);
  const visible = (text) => typeof text === 'string' && !!normal(text) && visibleText.includes(normal(text));
  const questions = (items) => Array.isArray(items) && items.length > 0 && items.every((item) =>
    item?.['@type'] === 'Question' && visible(item.name) && item.acceptedAnswer?.['@type'] === 'Answer'
    && visible(item.acceptedAnswer.text));
  switch (node['@type']) {
    case 'FAQPage': return questions(node.mainEntity);
    case 'Quiz': return visible(node.name) && questions(node.hasPart);
    case 'BreadcrumbList':
      return Array.isArray(node.itemListElement) && node.itemListElement.length >= 2
        && node.itemListElement.every((item, index) =>
          item?.['@type'] === 'ListItem' && item.position === index + 1 && visible(item.name) && /^https:\/\//.test(item.item));
    case 'Article':
    case 'BlogPosting': return visible(node.headline) && visible(node.author?.name) && /^https:\/\//.test(node.url);
    case 'Course': return visible(node.name) && visible(node.description) && visible(node.provider?.name);
    case 'Organization':
    case 'EducationalOrganization':
    case 'WebSite': return visible(node.name) && /^https:\/\//.test(node.url);
    default: return typeof node['@type'] === 'string' && !!node['@type'].trim();
  }
}

export function checkPage({ url, canonical = url, status, html, robotsHeader = '' }) {
  const page = inspect(html, url);
  const { headings, meta } = page;
  return {
    page,
    checks: {
      publicResponse: status === 200,
      metadata: !!(page.title && meta.description && meta['og:title'] && meta['og:description'] &&
        meta['og:url'] === canonical && meta['twitter:card']),
      canonical: page.canonicals.length === 1 && page.canonicals[0] === canonical,
      indexable: ![meta.robots, meta.googlebot, meta.bingbot, robotsHeader].some((value) => includesNoindex(value ?? '')),
      headings: headings.filter(([level]) => level === 1).length === 1 && headings[0]?.[0] === 1
        && headings.every(([level, title], index) => title && (!index || level <= headings[index - 1][0] + 1)),
      renderedContent: page.mainCount === 1 && !!page.main && page.links.some((link) => link.inMain && link.url !== url && link.url),
      structuredData: page.schema.length > 0 && page.schema.every((node) => schemaIsValid(node, page.visibleText)),
    },
  };
}

export function releaseChecklist(pages, evidence = {}) {
  const inspected = pages.map(checkPage);
  const pageCheck = (key) => inspected.length > 0 && inspected.every(({ checks }) => checks[key]);
  const uniqueField = (read) => new Set(inspected.map(({ page }) => normal(read(page) ?? '').toLowerCase())).size === pages.length;
  const checks = {
    publicResponse: pageCheck('publicResponse'),
    metadata: pageCheck('metadata') && uniqueField(({ title }) => title) && uniqueField(({ meta }) => meta.description),
    canonical: pageCheck('canonical'),
    indexable: pageCheck('indexable') && evidence.privateRoutes,
    headings: pageCheck('headings'),
    renderedContent: pageCheck('renderedContent'),
    structuredData: pageCheck('structuredData'),
    sitemap: evidence.sitemap,
    robots: evidence.robots,
    redirects: evidence.redirects,
    missingPages: evidence.missingPages,
    linkGraph: evidence.linkGraph,
    mobileAndPerformance: evidence.mobileAndPerformance,
    analytics: evidence.analytics,
  };
  return Object.entries(checks).map(([id, passed]) => ({
    id, status: passed == null ? 'pending' : passed ? 'pass' : 'fail',
  }));
}

export function checkLinkGraph(pages, statuses) {
  const reachable = new Set();
  const queue = pages.length ? [new URL('/', pages[0].url).href] : [];
  const indexed = new Map(pages.map(({ url, html }) => [url, inspect(html, url)]));
  const broken = [];
  for (const [source, page] of indexed) {
    for (const { url } of page.links) {
      if (url === null || statuses.get(url) >= 400 || statuses.get(url) === 0) broken.push({ source, url });
    }
  }
  for (const url of queue) {
    if (reachable.has(url)) continue;
    reachable.add(url);
    for (const link of indexed.get(url)?.links ?? []) {
      if (indexed.has(link.url) && !reachable.has(link.url)) queue.push(link.url);
    }
  }
  const unchecked = [...new Set([...indexed.values()].flatMap(({ links }) => links.map(({ url }) => url)))]
    .filter((url) => url && !statuses.has(url));
  return { broken, orphaned: [...indexed.keys()].filter((url) => !reachable.has(url)), unchecked };
}
