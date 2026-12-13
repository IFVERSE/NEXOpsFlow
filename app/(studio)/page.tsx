import { AppShell } from '@/components/studio/app-shell';
import { loadTasks } from '@/components/studio/lib/actions';
import { canReviewSeo, canUseSettings, platformSession } from '@/lib/platform-access';

export default async function HomePage() {
  const [session, admin, settings] = await Promise.all([platformSession(), canReviewSeo(), canUseSettings()]);
  const signedIn = session.state === 'ready';
  const initial = signedIn ? await loadTasks().catch(() => null) : undefined;
  return <AppShell key={signedIn ? session.userId : 'demo'} admin={admin} settings={settings || admin} signedIn={signedIn} initial={initial} />;
}
