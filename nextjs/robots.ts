import type { MetadataRoute } from 'next';
import { examticeOrigin } from './examtice-seo';

// Merge the sitemap field into the production handler and verify the public
// response through Cloudflare. See the production fixes in README.md.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/dashboard$', '/dashboard/', '/api$', '/api/', '/auth$', '/auth/', '/login', '/sign-in'],
    },
    sitemap: `${examticeOrigin}/sitemap.xml`,
  };
}
