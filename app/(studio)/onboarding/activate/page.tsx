import Link from 'next/link';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';

const messages: Record<string, string> = {
  expired: 'This confirmation link is invalid, expired, or already used. Sign in to request a new confirmation email.',
  provision: 'Your email is confirmed, but we could not finish workspace setup. Sign in and try again.',
  unavailable: 'Account activation is temporarily unavailable. Please try again shortly.',
  resent: 'If an account with that email needs confirmation, a new confirmation link is on its way.',
};

export default async function ActivatePage({ searchParams }: { searchParams: Promise<{ state?: string; status?: string; workspace?: string }> }) {
  const params = await searchParams;
  const active = params.state === 'ready';
  const signedIn = active || !!(await createClient(await cookies()).auth.getUser()).data.user;
  const workspace = params.workspace || 'My Workspace';
  return <main className="sign-in"><div className="sign-shell"><section className="card sign-panel" aria-labelledby="activation-title">
    <p className="eyebrow">ACCOUNT SETUP</p>
    <h1 id="activation-title">{active ? 'Your account is ready' : 'Activate your account'}</h1>
    {active ? <>
      <p>Your workspace <strong>{workspace}</strong> is ready.</p>
      <div className="activation-actions"><Link className="btn" href="/workspace">Start practicing</Link>
        <Link className="btn btn-outline" href="/workspace?setup=create">Set up your school</Link></div>
    </> : <>
      <p role="alert">{messages[params.status ?? ''] ?? 'Open the confirmation link from your email to finish setting up your account.'}</p>
      <div className="activation-actions">{signedIn && <Link className="btn" href="/workspace">Continue to workspace</Link>}
        {!signedIn && <form action="/api/v1/session" method="post"><input type="hidden" name="action" value="resend" />
          <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
          <button className="btn btn-outline">Resend confirmation</button></form>}
        {signedIn && <Link className="btn btn-outline" href="/sign-in">Sign in</Link>}</div>
    </>}
  </section></div></main>;
}
