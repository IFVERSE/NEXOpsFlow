import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { AppShell } from '@/components/studio/app-shell';
import { loadTasks } from '@/components/studio/lib/actions';
import { access as reviewAccess } from '../(platform)/seo-review/data';
import { canReviewSeo, canUseSettings, platformSession } from '@/lib/platform-access';
// A Server Component: next/dynamic would not split it and would add its client
// runtime to the studio entry, so it is imported directly.
import { PublicLanding } from './landing';

export const metadata = {
  title: 'NEXOpsFlow | From request to verified outcome',
  description: 'Plan operational work, review agent evidence, approve decisions and verify completed outcomes.',
};

export default async function HomePage({ searchParams }: {searchParams:Promise<{code?:string;error?:string}>}) {
  const {code,error} = await searchParams;
  if (code) redirect('/reset-password?code=' + encodeURIComponent(code));
  if (error) redirect('/reset-password?status=expired');
  const [session, admin, settings] = await Promise.all([platformSession(), canReviewSeo(), canUseSettings()]);
  const signedIn = session.state === 'ready';
  if (!signedIn && process.env.NODE_ENV === 'production') return <PublicLanding />;
  const [initial,review] = await Promise.all([signedIn ? loadTasks().catch(() => null) : undefined,
    signedIn ? reviewAccess().catch(() => null) : null]);
  const profileName = signedIn ? session.displayName : undefined;
  const organizationId = (await cookies()).get('nexops-org')?.value || process.env.NEXOPS_ORGANIZATION_ID;
  const setupHref = signedIn && !admin && !organizationId && !initial ? '/workspace' : undefined;
  return <AppShell key={signedIn ? session.userId : 'demo'} reviews={review?.state==='ready'} admin={admin} settings={settings || admin} signedIn={signedIn} initial={initial} profileName={profileName} setupHref={setupHref} />;
}
