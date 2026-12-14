import Link from 'next/link';
import { brand } from '@/components/studio/lib/workspace-data';
import { localExecutionEnabled, serverSupabaseConfig } from '../../utils/supabase/config';


const messages: Record<string, string> = {
  changed: 'Password updated. Sign in with your new password.',
  verify: 'Check your inbox for a confirmation link. Once verified, sign in with your password.',
  'workspace-error': 'Your account is signed in, but workspace setup could not be completed. Retry sign-in in a moment or contact support.',
  continue: 'Sign in with your email and password to continue.',
  mismatch: 'Use at least 12 characters and enter the same password twice.',
  limit: 'Too many attempts. Please wait before trying again.',
  failed: 'Could not register. Check your email address and password or try again later.',
  denied: 'This account does not have Super Admin access.',
  'role-error': 'Signed in, but access could not be checked. Retry administration.',
  invalid: 'Check your email and password and try again.',
  unavailable: 'Sign-in is temporarily unavailable.',
  'signed-out': 'You have signed out.',
};

export function AccountPage({ mode, status, report }: { mode: 'admin' | 'sign-up' | 'sign-in'; status?: string; report?:boolean }) {
  const signup = mode === 'sign-up';
  const admin = mode === 'admin';
  const enabled = !localExecutionEnabled() && !!serverSupabaseConfig();
  const message = status && Object.hasOwn(messages, status) ? messages[status] : undefined;
  return <main className="sign-in">
    <div className="sign-shell">
    <section className="sign-intro" aria-labelledby="sign-slogan">
      <Link href="/" className="brand"><img src="/assets/logo.svg" alt="" width="40" height="40" />{brand.name}</Link>
      <h1 id="sign-slogan" className="md-typescale-display-small">{brand.tagline}</h1>
      <p>Tell NEXOpsFlow what you need. Track progress and review results before approval.</p>
    </section>
    <section className="card sign-panel" aria-labelledby="sign-title">
      <h2 id="sign-title" className="md-typescale-headline-small">{signup ? 'Create account' : admin ? 'Super Admin sign-in' : 'Welcome back'}</h2>
      <p>{signup ? 'Create your profile, confirm your email, then create a workspace or accept an organization assignment.'
        : admin ? 'Use your Super Admin email and password.' : 'Sign in to your workspace'}</p>
      {message && <p role="status">{message}</p>}
      {status === 'role-error' && <a href="/admin">Retry administration</a>}
      {status === 'denied' || status === 'role-error' ? <>
        <a href="/">Open workspace</a>
        <form action="/api/v1/session" method="post">
          <button name="action" value="sign-out">Sign out</button>
        </form>
      </> : <>
      <form action="/api/v1/session" method="post">
        <input type="hidden" name="action" value={mode} />
        {report&&<input type="hidden" name="returnTo" value="seo-report"/>}
        <fieldset disabled={!enabled} aria-describedby={enabled ? undefined : 'sign-preview'}>
          {signup && <label>Your name<input name="display_name" type="text" autoComplete="name" maxLength={80} required /></label>}
          <label>Email<input name="email" type="email" autoComplete="username" placeholder="you@example.com" required maxLength={254} /></label>
          <label>Password<input name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 12 : 1} placeholder="Enter your password" required maxLength={256} /></label>
          {signup && <label>Confirm password<input type="password" name="confirm" autoComplete="new-password" required minLength={12} maxLength={256} /></label>}
          {signup && <small>Use at least 12 characters.</small>}
          <button className="btn">{signup ? 'Create account' : 'Sign in'}</button>
        </fieldset>
      </form>
      {!signup && enabled && <Link href="/reset-password">Forgot password?</Link>}
      {!enabled && <p className="key-muted" id="sign-preview">This preview uses sample data. Workspace sign-in requires a connected authentication service.</p>}
      {process.env.NODE_ENV !== 'production' && <Link href="/#tasks" className="btn btn-outline">Open demo workspace</Link>}
      {signup || admin ? <Link href="/sign-in">Back to sign in</Link> : <>
        <Link href="/sign-up">Create account</Link>
        <Link href="/sign-in?mode=admin">Super Admin sign-in</Link>
      </>}
      </>}
    </section>
    </div>
  </main>;
}
