import type { Metadata } from 'next';
import Link from 'next/link';
import { brand } from '@/components/studio/lib/workspace-data';
import { localExecutionEnabled, serverSupabaseConfig } from '../../utils/supabase/config';

export const metadata: Metadata = { title: 'Sign in | NEXOpsFlow' };

const messages: Record<string, string> = {
  invalid: 'Check your email and password and try again.',
  unavailable: 'Sign-in is temporarily unavailable.',
  'signed-out': 'You have signed out.',
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const enabled = !localExecutionEnabled() && !!serverSupabaseConfig();
  const { status } = await searchParams;
  const message = status && Object.hasOwn(messages, status) ? messages[status] : undefined;
  return <main className="sign-in">
    <div className="sign-shell">
    <section className="sign-intro" aria-labelledby="sign-slogan">
      <Link href="/" className="brand"><img src="/assets/logo.svg" alt="" width="40" height="40" />{brand.name}</Link>
      <h1 id="sign-slogan" className="md-typescale-display-small">{brand.tagline}</h1>
      <p>Tell NEXOpsFlow what you need. Track progress and review results before approval.</p>
    </section>
    <section className="card sign-panel" aria-labelledby="sign-title">
      <h2 id="sign-title" className="md-typescale-headline-small">Welcome back</h2>
      <p>Sign in to your workspace</p>
      <form action="/api/v1/session" method="post">
        <fieldset disabled={!enabled} aria-describedby={enabled ? undefined : 'sign-preview'}>
          <label>Email<input name="email" type="email" autoComplete="username" placeholder="you@example.com" required maxLength={254} /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required maxLength={256} /></label>
          <button className="btn">Sign in</button>
        </fieldset>
      </form>
      {message && <p role="status">{message}</p>}
      {enabled && <Link href="/reset-password">Forgot password?</Link>}
      {!enabled && <p className="key-muted" id="sign-preview">This preview uses sample data. Workspace sign-in requires a connected authentication service.</p>}
      <Link href="/#tasks" className="btn btn-outline">Open demo workspace</Link>
      <details><summary>Need access?</summary><p>Ask your organization admin for an invitation. After accepting, use Forgot password to set your first password.</p></details>
    </section>
    </div>
  </main>;
}
