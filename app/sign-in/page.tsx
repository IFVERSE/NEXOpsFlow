import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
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
    <Link href="/" className="sign-brand" aria-label="NEXOpsFlow overview">
      <img src="/assets/logo.svg" alt="" /><img src="/assets/wordmark.svg" alt="NEXOpsFlow" />
    </Link>
    <section className="sign-intro" aria-labelledby="sign-slogan">
      <h1 id="sign-slogan">Simplify Work. <br />Connect Teams. <br /><span>Accelerate Growth.</span></h1>
      <p>One calm place to plan, run and grow your digital operations.</p>
      <img src="/assets/planet-orb.svg" alt="" />
    </section>
    <section className="card sign-panel" aria-labelledby="sign-title">
      <Image className="key-avatar" src="/assets/avatar.jpg" width={48} height={48} alt="" />
      <h2 id="sign-title">{enabled ? 'Welcome back' : 'Welcome back, Ayuk'}</h2>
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
  </main>;
}
