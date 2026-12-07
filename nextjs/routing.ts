import { examticeOrigin, examSlugRedirects } from './examtice-seo';

export function seoRedirect(request: Request, publishedPaths: ReadonlySet<string>): Response | undefined {
  if (request.method !== 'GET' && request.method !== 'HEAD') return;
  const source = new URL(request.url);
  const preferred = new URL(examticeOrigin);
  if (source.hostname !== preferred.hostname && source.hostname !== 'examtice.com') return;
  const migration = examSlugRedirects(publishedPaths).find(({ source: path }) => path === source.pathname);
  if (source.origin === preferred.origin && !migration) return;
  preferred.pathname = migration?.destination ?? source.pathname;
  preferred.search = source.search;
  return Response.redirect(preferred, 301);
}

export function slug(value: string): string {
  const result = value.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!result) throw new Error('A slug needs at least one letter or digit');
  return result;
}

export function examPaths(exam: string, subject: string, topic: string) {
  const examPath = `/exams/${slug(exam)}` as const;
  const subjectPath = `${examPath}/${slug(subject)}` as const;
  const topicSlug = slug(topic);
  if (topicSlug === 'practice') throw new Error('The practice segment is reserved');
  return { examPath, subjectPath, topicPath: `${subjectPath}/${topicSlug}`, practicePath: `${subjectPath}/practice` } as const;
}

export function slugCollisions(names: readonly string[]) {
  const groups = new Map<string, string[]>();
  for (const name of names) {
    const key = slug(name);
    groups.set(key, [...(groups.get(key) ?? []), name]);
  }
  return [...groups].filter(([, group]) => group.length > 1);
}
