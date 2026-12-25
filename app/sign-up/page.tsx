import { AccountPage } from '../sign-in/account';

export const metadata = { title: 'Create account | NEXOpsFlow' };

export default async function SignUp({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  return <AccountPage mode="sign-up" status={(await searchParams).status} />;
}
