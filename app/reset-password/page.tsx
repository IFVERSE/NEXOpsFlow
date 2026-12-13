import Link from 'next/link';
import EmailRecovery from './email-recovery';
import { localExecutionEnabled, serverSupabaseConfig } from '@/utils/supabase/config';

export const metadata = { title: 'Reset password | NEXOpsFlow', referrer: 'strict-origin', robots: { index: false } } as const;

const messages: Record<string, string> = {
  invalid: 'Enter a valid email address.',
  sent: 'If an account exists, check your inbox and spam folder. Open the latest link in this same browser and device.',
  expired: 'This link is invalid or expired. Request a new link and open it in this browser.',
  rejected: 'Password not saved. Request a new link and choose a different strong password.',
  unavailable: 'Recovery is temporarily unavailable. Wait a few minutes and try again.',
  mismatch: 'Enter matching passwords with at least 12 characters.',
};

export default async function ResetPassword({ searchParams }: {
  searchParams: Promise<{ code?: string; status?: string; error?: string }>;
}) {
  const { code, status, error } = await searchParams;
  const reset = typeof code === 'string' && !!code && !error;
  const enabled = !localExecutionEnabled() && !!serverSupabaseConfig();
  const state = !enabled ? 'unavailable' : error ? 'expired' : status;
  return <main className="sign-in">
    <Link href="/sign-in" className="sign-brand">NEXOpsFlow</Link>
    <section className="sign-intro"><h1>Get back to <span>your workspace.</span></h1></section>
    <section className="card sign-panel" aria-labelledby="reset-title">
      <EmailRecovery>
      <h2 id="reset-title">{reset ? 'Set your password' : 'Forgot password?'}</h2>
      <p>{reset ? 'Use at least 12 characters.' : 'Enter your email to create or reset your password. Open the email link in this browser.'}</p>
      {state && Object.hasOwn(messages, state) && <p role="status">{messages[state]}</p>}
      <form action="/api/v1/session" method="post">
        <fieldset disabled={!enabled}>
          <input type="hidden" name="action" value={reset ? 'reset' : 'forgot'} />
          {reset ? <>
            <input type="hidden" name="code" value={code} />
            <label>New password<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
            <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={256} /></label>
          </> : <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>}
          <button className="btn">{reset ? 'Save password' : 'Send reset link'}</button>
        </fieldset>
      </form>
      </EmailRecovery>
      <Link href="/sign-in">Back to sign in</Link>
    </section>
  </main>;
}
