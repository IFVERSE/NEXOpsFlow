import type { MetadataRoute } from 'next';

const origin = 'https://www.examtice.com';

const pages = [
  ['/', '2026-12-10', 'daily', 1.0],
  ['/exams', '2026-12-10', 'weekly', 0.9],
  ['/practice', '2026-12-10', 'weekly', 0.9],
  ['/exams/utme-jamb', '2026-12-10', 'weekly', 0.8],
  ['/exams/post-utme', '2026-12-10', 'weekly', 0.8],
  ['/exams/jamb-utme-novels', '2026-12-10', 'monthly', 0.7],
  ['/exams/waec', '2026-12-10', 'weekly', 0.8],
  ['/exams/neco-ssce', '2026-12-10', 'weekly', 0.8],
  ['/exams/bece', '2026-12-10', 'monthly', 0.7],
  ['/exams/ncee', '2026-12-10', 'monthly', 0.7],
  ['/exams/ijmb', '2026-12-10', 'monthly', 0.7],
  ['/exams/sat', '2026-12-10', 'monthly', 0.7],
  ['/exams/ielts', '2026-12-10', 'monthly', 0.7],
  ['/exams/plab', '2026-12-10', 'monthly', 0.7],
  ['/exams/ican', '2026-12-10', 'monthly', 0.7],
  ['/exams/ciin', '2026-12-10', 'monthly', 0.7],
  ['/exams/nigerian-law-school', '2026-12-10', 'monthly', 0.7],
  ['/exams/nmcn', '2026-12-10', 'monthly', 0.7],
  ['/exams/pcn', '2026-12-10', 'monthly', 0.7],
  ['/exams/trcn', '2026-12-10', 'monthly', 0.7],
  ['/exams/university-of-abuja-nursing', '2026-12-10', 'monthly', 0.6],
  ['/exams/civil-service', '2026-12-10', 'weekly', 0.8],
  ['/exams/fcsc', '2026-12-10', 'weekly', 0.8],
  ['/exams/fts', '2026-12-10', 'monthly', 0.7],
  ['/exams/inec', '2026-12-10', 'monthly', 0.7],
  ['/exams/icpc', '2026-12-10', 'monthly', 0.7],
  ['/exams/ndlea', '2026-12-10', 'monthly', 0.7],
  ['/exams/current-affairs', '2026-12-10', 'monthly', 0.7],
  ['/exams/n-power', '2026-12-10', 'monthly', 0.7],
  ['/exams/faan', '2026-12-10', 'monthly', 0.7],
  ['/exams/nigerian-army', '2026-12-10', 'weekly', 0.8],
  ['/exams/nda', '2026-12-10', 'weekly', 0.8],
  ['/exams/nigerian-air-force', '2026-12-10', 'weekly', 0.8],
  ['/exams/nigerian-navy', '2026-12-10', 'weekly', 0.8],
  ['/exams/police', '2026-12-10', 'weekly', 0.8],
  ['/exams/immigration', '2026-12-10', 'monthly', 0.7],
  ['/exams/customs', '2026-12-10', 'monthly', 0.7],
  ['/exams/correctional-service', '2026-12-10', 'monthly', 0.7],
  ['/exams/frsc', '2026-12-10', 'weekly', 0.8],
  ['/blog', '2026-12-10', 'weekly', 0.6],
  ['/guide', '2026-12-10', 'monthly', 0.5],
  ['/faq', '2026-12-10', 'monthly', 0.4],
  ['/about', '2026-12-10', 'yearly', 0.3],
  ['/contact', '2026-12-10', 'yearly', 0.3],
  ['/affiliates', '2026-12-10', 'monthly', 0.4],
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  return pages.map(([path, lastModified, changeFrequency, priority]) => ({
    url: origin + path, lastModified, changeFrequency, priority,
  }));
}
