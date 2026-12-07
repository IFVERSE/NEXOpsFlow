import type { ApprovedPage } from './discovery';

// Starter snapshot from the December 4 audit. Replace only after staging approval.
const paths = [
  '/exams/6a03134b46e9a202c00bd461',
  '/exams/6a03134b46e9a202c00bd463',
  '/exams/6a03134b46e9a202c00bd460',
  '/exams/6a03134b46e9a202c00bd470',
  '/exams/6aeda6e44dacee1af06fbe42',
  '/blog/neco-gce-2026-timetable-is-out-check-dates',
  '/blog/waec-gce-2026-cbt-timetable-released',
  '/blog/uniosun-releases-2026-post-utme-results',
  '/',
  '/exams',
  '/practice',
  '/blog',
  '/guide',
  '/about',
  '/contact',
  '/privacy-policy',
  '/terms-of-service',
] as const;

export const sitemapSnapshot: ApprovedPage[] = paths.map((path) => ({
  path, approved: true, indexable: true, signedOutAccessible: true,
}));
