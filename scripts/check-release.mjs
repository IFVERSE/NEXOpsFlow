import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkLinkGraph, checkPage, releaseChecklist } from './seo-release-checklist.mjs';

const [manifest, ...flags] = process.argv.slice(2);
if (!manifest) throw new Error('Usage: node scripts/check-release.mjs manifest.json [--audit]');
const config = JSON.parse(await readFile(manifest, 'utf8'));
const origin = new URL(config.origin).origin;
const expectedOrigin = new URL(config.canonicalOrigin ?? origin).origin;
const statuses = new Map();
async function request(path, base = origin) {
  const url = new URL(path, base);
  try {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12000) });
    statuses.set(url.href, response.status);
    return { url: url.href, status: response.status, headers: response.headers, body: await response.text() };
  } catch (error) {
    statuses.set(url.href, 0);
    console.error(`${url.href}: ${error.cause?.code ?? error.message}`);
    return { url: url.href, status: 0, headers: new Headers(), body: '' };
  }
}

if (!Array.isArray(config.paths) || !config.paths.length ||
  config.paths.some((path) => !path.startsWith('/') || new URL(path, origin).origin !== origin)) {
  throw new Error('Supply a non-empty paths list using local site paths');
}
const pages = [];
for (const path of config.paths) {
  const { url, status, headers, body } = await request(path);
  const input = {
    url, status, html: body, canonical: new URL(path, expectedOrigin).href,
    robotsHeader: headers.get('x-robots-tag') ?? '',
  };
  pages.push(input);
  const failed = Object.entries(checkPage(input).checks).filter(([, passed]) => !passed).map(([id]) => id);
  console.log(`${status || 'unreachable'} ${url} ${failed.join(', ')}`);
}
const robots = await request('/robots.txt');
const sitemap = await request('/sitemap.xml');
function parseSitemap({ status, body }) {
  if (status !== 200) throw new Error(`Sitemap returned HTTP ${status}`);
  const script = fileURLToPath(new URL('./read-sitemap.py', import.meta.url));
  const result = spawnSync(process.env.SEO_PYTHON || 'python', [script], { input: Buffer.from(body), maxBuffer: 52_428_800 });
  if (result.error || result.status !== 0) throw new Error(result.error?.message ?? 'Invalid sitemap XML');
  return JSON.parse(result.stdout);
}

async function readSitemapLocations() {
  const root = parseSitemap(sitemap);
  if (root.kind === 'url') return root.locations;
  if (new Set(root.locations).size !== root.locations.length) throw new Error('Duplicate sitemap children');
  const urls = [];
  for (const location of root.locations) {
    const child = new URL(location);
    if (child.origin !== expectedOrigin || child.search || child.hash) throw new Error('Invalid sitemap child URL');
    const parsed = parseSitemap(await request(child.pathname));
    if (parsed.kind !== 'url') throw new Error('Sitemap children must be URL sets');
    urls.push(...parsed.locations);
  }
  return urls;
}

const sitemapUrls = await readSitemapLocations().catch((error) => {
  console.error(error.message);
  return [];
});
const canonicals = new Set(pages.map(({ canonical }) => canonical));
const evidence = {
  sitemap: sitemapUrls.length === canonicals.size && new Set(sitemapUrls).size === canonicals.size
    && sitemapUrls.every((url) => canonicals.has(url)),
  robots: robots.status === 200 && robots.body.split(/\r?\n/).some((line) =>
    line.trim() === `Sitemap: ${expectedOrigin}/sitemap.xml`),
};
if (config.missing?.length) {
  const results = [];
  for (const path of config.missing) results.push((await request(path)).status === 404);
  evidence.missingPages = results.every(Boolean);
}
if (config.redirects?.length) {
  const results = [];
  for (const { from, to } of config.redirects) {
    const response = await request(from);
    const destination = response.headers.get('location');
    results.push(response.status === 301 && !!destination && new URL(destination, response.url).href === to &&
      (await request(to)).status === 200);
  }
  evidence.redirects = results.every(Boolean);
}
if (config.privatePaths?.length) {
  const results = [];
  for (const { path, loginPath } of config.privatePaths) {
    const { status, headers, url } = await request(path);
    const redirect = headers.get('location');
    const login = redirect ? new URL(redirect, url) : null;
    results.push([401, 403].includes(status) || (status >= 300 && status < 400 &&
      login?.origin === origin && login.pathname === loginPath));
  }
  evidence.privateRoutes = results.every(Boolean);
}
if (!flags.includes('--audit')) {
  const graph = checkLinkGraph(pages, statuses);
  for (const url of graph.unchecked) await request(url);
  const checked = checkLinkGraph(pages, statuses);
  evidence.linkGraph = !checked.broken.length && !checked.orphaned.length;
  console.log(JSON.stringify(checked));
}
for (const id of ['mobileAndPerformance', 'analytics']) {
  if (typeof config.evidence?.[id] === 'boolean') evidence[id] = config.evidence[id];
}
const result = releaseChecklist(pages, evidence);
console.log(JSON.stringify(result, null, 2));
if (result.some(({ status }) => status !== 'pass')) process.exitCode = 1;
