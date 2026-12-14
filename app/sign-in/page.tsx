import { AccountPage } from './account';
import { redirect } from 'next/navigation';

export const metadata = { title: 'Sign in | NEXOpsFlow' };

export default async function SignInPage({ searchParams }: {
  searchParams: Promise<{ status?: string; mode?: string; code?: string; sb_flow_id?: string; returnTo?: string }>;
}) {
  const { status, mode, code, sb_flow_id: flowId, returnTo } = await searchParams;
  if (code) redirect('/auth/callback?code=' + encodeURIComponent(code) +
    (flowId ? '&sb_flow_id=' + encodeURIComponent(flowId) : ''));
  return <AccountPage report={returnTo==='seo-report'} mode={mode === 'admin' ? 'admin' : 'sign-in'} status={code ? 'continue' : status} />;
}
