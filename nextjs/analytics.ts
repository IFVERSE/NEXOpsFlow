export const analyticsEvents = [
  'organic_landing_view', 'exam_hub_view', 'sample_question_view', 'practice_start',
  'registration_start', 'registration_complete', 'subscription_start', 'purchase_complete',
] as const;

type Event = typeof analyticsEvents[number];
const landingPageTypes = ['home', 'directory', 'exam', 'subject', 'topic', 'practice', 'article', 'other'] as const;
const sources = ['organic', 'direct', 'referral', 'email', 'social', 'paid', 'unknown'] as const;
type Context = {
  exam: string | null;
  subject: string | null;
  landingPageType: typeof landingPageTypes[number];
  source: typeof sources[number];
};

export function seoEvent(
  event: Event,
  context: Context,
  catalogue: ReadonlyMap<string, ReadonlySet<string>>,
) {
  if (!analyticsEvents.includes(event)) throw new Error('Unknown SEO event');
  if (!landingPageTypes.includes(context.landingPageType) || !sources.includes(context.source)) {
    throw new Error('Use an approved landing-page type and source');
  }
  if (context.exam !== null && !catalogue.has(context.exam)) throw new Error('Unknown exam');
  if (context.subject !== null && !catalogue.get(context.exam ?? '')?.has(context.subject)) {
    throw new Error('Subject must belong to the approved exam');
  }
  return {
    event,
    exam: context.exam,
    subject: context.subject,
    landing_page_type: context.landingPageType,
    source: context.source,
  };
}
