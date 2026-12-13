import { AccountPage } from './account';

export const metadata = { title: 'Sign in | NEXOpsFlow' };

export default async function SignInPage({ searchParams }: {
  searchParams: Promise<{ status?: string; mode?: string; code?: string; returnTo?: string }>;
}) {
  const { status, mode, code, returnTo } = await searchParams;
  return <AccountPage report={returnTo==='seo-report'} mode={mode === 'admin' ? 'admin' : 'sign-in'} status={code ? 'continue' : status} />;
}
