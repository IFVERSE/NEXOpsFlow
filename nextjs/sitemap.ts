import type { MetadataRoute } from 'next';
import { examticeOrigin } from './examtice-seo';
import { approvedPaths } from './discovery';
import { sitemapSnapshot } from './approved-sitemap';

// Next.js serves this at /sitemap.xml when installed in the app directory.
export default function sitemap(): MetadataRoute.Sitemap {
  return approvedPaths(sitemapSnapshot).map((path) => ({ url: `${examticeOrigin}${path}` }));
}
