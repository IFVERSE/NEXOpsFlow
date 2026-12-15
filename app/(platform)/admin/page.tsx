import { redirect } from 'next/navigation';
import { canReviewSeo, platformSession } from '@/lib/platform-access';
import Review from './review';
import Link from 'next/link';
import Members from './members';
import SearchAnalysis from './search-analysis';
import { listAnalysisHistory } from '@/lib/search-analysis-store';

export const metadata = { title: 'Administration | NEXOpsFlow' };

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ view?: string; org?: string }>;
}) {
  const session = await platformSession();
  if (session.state === 'signed-out') redirect('/sign-in?mode=admin');
  if (session.state !== 'ready') redirect('/sign-in?status=unavailable');
  if (!await canReviewSeo()) redirect('/sign-in?status=denied');
  const { view, org } = await searchParams;
  const navigation = <header className="key-heading flex-wrap gap-3">
    <div><p>Super Admin</p><h1>Administration</h1></div>
    <nav className="flex flex-wrap gap-3" aria-label="Administration">
      <Link className="btn btn-outline" href="/">Overview</Link>
      <Link className="btn btn-outline" href="/workspace">Workspaces</Link>
      <Link className="btn btn-outline" href="/seo-review">Examtice files</Link>
      <Link className={view !== 'seo' && view !== 'search' ? 'btn' : 'btn btn-outline'} href="/admin">Users & roles</Link>
      <Link className={view === 'search' ? 'btn' : 'btn btn-outline'} href="/admin?view=search">Search analysis</Link>
      <Link className={view === 'seo' ? 'btn' : 'btn btn-outline'} href="/admin?view=seo">SEO review</Link>
    </nav>
  </header>;
  if (view === 'search') {
    const history = await listAnalysisHistory();
    return <section className="key-page">{navigation}
      <SearchAnalysis enabled={!!(process.env.NEXOPS_INTELLIGENCE_URL || process.env.NEXOPS_ANALYSIS_URL) && (process.env.NEXOPS_ANALYSIS_KEY?.length ?? 0) >= 32}
        initialHistory={history.data} historyError={history.error} />
    </section>;
  }
  if (view !== 'seo') {
    const { data: memberships, error } = await session.supabase.from('organization_memberships')
      .select('organization_id,organizations(name)').eq('user_id', session.userId).eq('role', 'admin');
    const organizations = memberships?.map(({ organization_id, organizations }) => ({
      id: organization_id, name: (Array.isArray(organizations) ? organizations[0] : organizations)?.name,
    })) ?? [];
    const tenant = organizations.find(item => item.id === org) ?? organizations[0];
    if (!tenant) return <section className="key-page">{navigation}
      <p role="status">{error ? 'Cannot load organizations.' : 'No administered organizations.'}</p>
    </section>;
    const [directory, assignments] = await Promise.all([
      session.supabase.rpc('admin_directory', { tenant: tenant.id }),
      session.supabase.rpc('admin_workspace_access', { tenant: tenant.id }),
    ]);
    return <section className="key-page">{navigation}
      <nav className="flex flex-wrap gap-3" aria-label="Organizations">
        {organizations.map(item => <Link key={item.id} href={'/admin?org=' + item.id}
          aria-current={item.id === tenant.id ? 'page' : undefined}
          className={item.id === tenant.id ? 'btn' : 'btn btn-outline'}>{item.name}</Link>)}
      </nav>
      {directory.error ? <p role="alert">Cannot load members. Refresh to retry.</p>
        : <Members key={tenant.id} tenant={tenant.id} directory={directory.data} assignments={assignments.data} />}
    </section>;
  }
  const { data, error } = await session.supabase.from('jobs')
    .select('id,status,task_type,logs,created_at,target_url,technical_files(live_content,draft,explanation)')
    .order('created_at', { ascending: false }).limit(30);
  if (error) return <>{navigation}<p role="alert">Could not load the SEO queue. Refresh to retry.</p></>;
  const { data: tenant } = await session.supabase.from('organizations').select('id')
    .eq('name', 'Examtice').maybeSingle();
  return <>{navigation}<Review jobs={data} tenant={tenant?.id} /></>;
}
