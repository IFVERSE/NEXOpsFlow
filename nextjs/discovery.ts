import { canonicalUrl } from './examtice-seo';

type Path = `/${string}`;
export type ApprovedPage = {
  path: Path;
  approved: boolean;
  indexable: boolean;
  signedOutAccessible: boolean;
};

export function approvedPaths(pages: readonly ApprovedPage[]): Path[] {
  return [...new Set(pages
    .filter(({ path, approved, indexable, signedOutAccessible }) =>
      approved && indexable && signedOutAccessible &&
      !/^\/(?:dashboard|api|auth|login|sign-in|checkout)(?:\/|$)/.test(path))
    .map(({ path }) => {
      canonicalUrl(path);
      return path;
    }))];
}

export function sitemapDiff(current: readonly Path[], proposed: readonly Path[]) {
  return {
    added: proposed.filter((path) => !current.includes(path)),
    removed: current.filter((path) => !proposed.includes(path)),
  };
}

export function reconcileRoutes(inventory: readonly Path[], metadata: readonly Path[], sitemap: readonly Path[]) {
  return { inventory: sitemapDiff(inventory, sitemap), metadata: sitemapDiff(metadata, sitemap) };
}

export function sitemapIndex(children: readonly Path[]) {
  const entries = children.map((path) => {
    const url = canonicalUrl(path).replace(/&/g, '&amp;');
    return `<sitemap><loc>${url}</loc></sitemap>`;
  }).join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</sitemapindex>`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}

export function llmsText(name: string, summary: string, pages: readonly ApprovedPage[], titles: ReadonlyMap<Path, string>) {
  const line = (value: string) => value.replace(/\s+/g, ' ').trim();
  const links = approvedPaths(pages).map((path) => {
    const title = line(titles.get(path) ?? path).replace(/[\\[\]]/g, '\\$&');
    return `- [${title}](<${canonicalUrl(path)}>)`;
  });
  return [`# ${line(name)}`, '', `> ${line(summary)}`, '', '## Public pages', '', ...links, ''].join('\n');
}
