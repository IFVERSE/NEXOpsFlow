import { AccountPage } from './account';

export const metadata = { title: 'Sign in | NEXOpsFlow' };

export default async function SignInPage({ searchParams }: {
  searchParams: Promise<{ status?: string; mode?: string; code?: string }>;
}) {
  const { status, mode, code } = await searchParams;
  return <AccountPage mode={mode === 'admin' ? 'admin' : 'sign-in'} status={code ? 'continue' : status} />;
}
