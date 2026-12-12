import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/api/', '/dashboard', '/private'] },
    sitemap: 'https://www.examtice.com/sitemap.xml',
  };
}
