import { notFound, redirect } from 'next/navigation';
import { canReviewSeo, platformSession } from '@/lib/platform-access';
import Review from './review';

export default async function AdminPage() {
  const session = await platformSession();
  if (session.state === 'signed-out') redirect('/sign-in');
  if (session.state !== 'ready' || !await canReviewSeo()) notFound();
  const { data, error } = await session.supabase.from('jobs')
    .select('id,status,task_type,logs,created_at,target_url,technical_files(live_content,draft,explanation)')
    .order('created_at', { ascending: false }).limit(30);
  if (error) return <p role="alert">Could not load the SEO queue. Refresh to retry.</p>;
  const { data: tenant } = await session.supabase.from('organizations').select('id')
    .eq('name', 'Examtice').maybeSingle();
  return <Review jobs={data} tenant={tenant?.id} />;
}
