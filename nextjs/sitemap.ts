import type { MetadataRoute } from 'next';
import { examticeOrigin, publicPageCopy } from './examtice-seo';

// Next.js serves this at /sitemap.xml when installed in the app directory.
// The route list lives in examtice-seo.ts alongside its page metadata.
export default function sitemap(): MetadataRoute.Sitemap {
  return Object.keys(publicPageCopy).map((path) => ({ url: `${examticeOrigin}${path}` }));
}
