import type { MetadataRoute } from 'next';
import { examticeOrigin } from './examtice-seo';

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
