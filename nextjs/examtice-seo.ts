import type { Metadata } from 'next';

export const examticeOrigin = 'https://www.examtice.com';

export const publicPageCopy = {
  "/": [
    "Examtice | Exam Prep, CBT Practice and Past Questions",
    "Prepare for JAMB, WAEC, NECO and other exams with Examtice. Take a readiness test, review explanations and track your progress."
  ],
  "/exams": [
    "Browse Exams and Past Questions | Examtice",
    "Explore Examtice exam categories, including JAMB UTME, WAEC, NECO SSCE, BECE, ICAN and recruitment exams."
  ],
  "/practice": [
    "Free Exam Readiness Test | Examtice",
    "Try Examtice’s public readiness test. Practice exam questions and discover the areas to focus on next."
  ],
  "/blog": [
    "Exam Updates and Study Guides | Examtice",
    "Read examination updates, registration news, study tips and Examtice guides."
  ],
  "/guide": [
    "Examtice User Guide | Practice, Reports and Study Tools",
    "Learn how to choose an exam, configure a practice test, review results and use Examtice progress reports."
  ],
  "/about": [
    "About Examtice | Exam Preparation and Learning Tools",
    "Learn how Examtice helps students and professionals practice for exams and track their progress."
  ],
  "/contact": [
    "Contact Examtice | Exam Practice and Account Support",
    "Get in touch with Examtice for help with exam practice, your account or subscriptions."
  ],
  "/privacy-policy": [
    "Privacy Policy | Examtice",
    "Read how Examtice handles personal information across its exam preparation services."
  ],
  "/terms-of-service": [
    "Terms of Service | Examtice",
    "Read the terms governing Examtice’s exam practice, subscriptions and related services."
  ],
  "/blog/neco-gce-2026-timetable-is-out-check-dates": [
    "NECO GCE 2026 Timetable and Exam Dates | Examtice",
    "Review the 2026 NECO External SSCE exam dates and candidate instructions."
  ],
  "/blog/waec-gce-2026-cbt-timetable-released": [
    "WAEC GCE 2026 CBT Timetable | Examtice",
    "See Examtice’s update on the 2026 WAEC GCE computer-based examination timetable."
  ],
  "/blog/uniosun-releases-2026-post-utme-results": [
    "UNIOSUN 2026 Post-UTME Results | Examtice",
    "Find out how to check the 2026 UNIOSUN Post-UTME screening results."
  ],
  "/exams/6a03134b46e9a202c00bd461": [
    "JAMB UTME CBT Practice | Examtice",
    "Prepare for JAMB UTME with Examtice. Explore the exam and start computer-based test practice."
  ],
  "/exams/6a03134b46e9a202c00bd463": [
    "WAEC Exam Practice | Examtice",
    "Review WAEC exam information and explore practice questions on Examtice."
  ],
  "/exams/6a03134b46e9a202c00bd460": [
    "NECO SSCE Exam Practice | Examtice",
    "Review NECO SSCE exam information and explore practice questions on Examtice."
  ],
  "/exams/6a03134b46e9a202c00bd470": [
    "ICAN Exam Practice | Examtice",
    "Review ICAN exam information and explore professional exam practice on Examtice."
  ],
  "/exams/6aeda6e44dacee1af06fbe42": [
    "Digital SAT Exam Practice | Examtice",
    "Review SAT exam information, including Math and Reading and Writing, on Examtice."
  ],
} as const;

export function canonicalUrl(path: `/${string}`): string {
  const url = new URL(path, examticeOrigin);
  if (url.origin !== examticeOrigin || url.pathname !== path || url.href !== examticeOrigin + path ||
    path.includes('?') || path.includes('#')) {
    throw new Error(`Expected a canonical site path: ${path}`);
  }
  return url.href;
}

export function buildMetadata(
  path: `/${string}`,
  title: string,
  description: string,
  index = true,
): Metadata {
  const canonical = canonicalUrl(path);
  if (!title.trim() || !description.trim()) throw new Error('Title and description are required');

  return {
    title: { absolute: title },
    description,
    alternates: { canonical },
    openGraph: { type: 'website', siteName: 'Examtice', url: canonical, title, description },
    twitter: { card: 'summary', title, description },
    robots: { index, follow: true },
  };
}

export const pageMetadata = buildMetadata;

export function publicPageMetadata(path: keyof typeof publicPageCopy): Metadata {
  const [title, description] = publicPageCopy[path];
  return pageMetadata(path, title, description);
}

export const examSlugMigrations = {
  '/exams/6a03134b46e9a202c00bd461': '/exams/jamb-utme',
  '/exams/6a03134b46e9a202c00bd463': '/exams/waec',
  '/exams/6a03134b46e9a202c00bd460': '/exams/neco',
  '/exams/6a03134b46e9a202c00bd470': '/exams/ican',
  '/exams/6aeda6e44dacee1af06fbe42': '/exams/sat',
} as const;

const jambExamPath = '/exams/6a03134b46e9a202c00bd461';

export const jambPilotHeading = 'JAMB UTME CBT Practice';

export function jambPilotMetadata(slugIsPublished: boolean): Metadata {
  const [title, description] = publicPageCopy[jambExamPath];
  const path = slugIsPublished ? examSlugMigrations[jambExamPath] : jambExamPath;
  return pageMetadata(path, title, description);
}

// Pass only equivalent, published destinations that were verified in staging.
export function examSlugRedirects(publishedPaths: ReadonlySet<string>) {
  return Object.entries(examSlugMigrations)
    .filter(([, destination]) => publishedPaths.has(destination))
    .map(([source, destination]) => ({ source, destination, permanent: true as const }));
}

export function breadcrumbJsonLd(
  trail: readonly [
    { name: string; path: `/${string}` },
    { name: string; path: `/${string}` },
    ...{ name: string; path: `/${string}` }[],
  ],
): string {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(({ name, path }, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name,
      item: canonicalUrl(path),
    })),
  }).replace(/</g, '\\u003c');
}
