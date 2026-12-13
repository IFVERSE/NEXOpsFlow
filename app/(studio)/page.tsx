import { redirect } from 'next/navigation';
import { AppShell } from '@/components/studio/app-shell';
import { loadTasks } from '@/components/studio/lib/actions';
import { canReviewSeo, canUseSettings, platformSession } from '@/lib/platform-access';

export default async function HomePage({ searchParams }: {searchParams:Promise<{code?:string;error?:string}>}) {
  const {code,error} = await searchParams;
  if (code) redirect('/reset-password?code=' + encodeURIComponent(code));
  if (error) redirect('/reset-password?status=expired');
  const [session, admin, settings] = await Promise.all([platformSession(), canReviewSeo(), canUseSettings()]);
  const signedIn = session.state === 'ready';
  if (!signedIn && process.env.NODE_ENV === 'production') redirect('/sign-in');
  const initial = signedIn ? await loadTasks().catch(() => null) : undefined;
  return <AppShell key={signedIn ? session.userId : 'demo'} admin={admin} settings={settings || admin} signedIn={signedIn} initial={initial} />;
}
