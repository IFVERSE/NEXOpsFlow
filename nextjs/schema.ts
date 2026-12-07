import { canonicalUrl, examticeOrigin } from './examtice-seo';

type Path = `/${string}`;
type AnsweredQuestion = { question: string; answer: string };

export const schema = {
  organization: (name: string, educational = false) => ({
    '@type': educational ? 'EducationalOrganization' : 'Organization', name, url: examticeOrigin,
  }),
  website: (name: string) => ({ '@type': 'WebSite', name, url: examticeOrigin }),
  article: (type: 'Article' | 'BlogPosting', path: Path, headline: string, author: string) => ({
    '@type': type, url: canonicalUrl(path), headline, author: { '@type': 'Person', name: author },
  }),
  course: (name: string, description: string, provider: string) => ({
    '@type': 'Course', name, description, provider: { '@type': 'Organization', name: provider },
  }),
  faq: (visibleQuestions: readonly AnsweredQuestion[]) => ({
    '@type': 'FAQPage', mainEntity: visibleQuestions.map(question),
  }),
  quiz: (name: string, visibleQuestions: readonly AnsweredQuestion[]) => ({
    '@type': 'Quiz', name, hasPart: visibleQuestions.map(question),
  }),
};

function question({ question: name, answer: text }: AnsweredQuestion) {
  if (!name.trim() || !text.trim()) throw new Error('Questions and answers require visible text');
  return { '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } };
}

export function serializeSchema(node: ReturnType<(typeof schema)[keyof typeof schema]>): string {
  return JSON.stringify({ '@context': 'https://schema.org', ...node }).replace(/</g, '\\u003c');
}
