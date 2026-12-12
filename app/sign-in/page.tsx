import type { Metadata } from 'next';
import { brand } from '@/lib/workspace-data';
import { hostedConfig } from '../supabase-server';

export const metadata: Metadata = { title: 'Sign in | NEXOpsFlow' };

const messages: Record<string, string> = {
  invalid: 'Check your email and password and try again.',
  unavailable: 'Sign-in is temporarily unavailable.',
  'signed-out': 'You have signed out.',
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const enabled = !!hostedConfig();
  const { status } = await searchParams;
  const message = status && Object.hasOwn(messages, status) ? messages[status] : undefined;
  return (
    <main className="sign-in">
      <div className="sign-shell">
        <section className="sign-intro" aria-labelledby="sign-slogan">
          <a href="/" className="brand" aria-label={brand.name + ' overview'}>
            <img src="/assets/logo.svg" alt="" width="40" height="40" />
            <span className="md-typescale-title-large">{brand.name}</span>
          </a>
          <h1 id="sign-slogan" className="md-typescale-display-small">{brand.tagline}</h1>
          <p className="md-typescale-body-large">
            Tell NEXOpsFlow what you need. It coordinates the work, runs permitted actions, tracks progress and brings the result back for your approval.
          </p>
        </section>

        <section className="card sign-panel" aria-labelledby="sign-title">
          <h2 id="sign-title" className="md-typescale-headline-small">Welcome back</h2>
          <p className="md-typescale-body-medium muted">Sign in to your workspace</p>
          <form action="/api/v1/session" method="post">
            <fieldset disabled={!enabled} aria-describedby={enabled ? undefined : 'sign-preview'}>
              <md-outlined-text-field label="Email" name="email" type="email" autocomplete="username" required maxlength={254} />
              <md-outlined-text-field label="Password" name="password" type="password" autocomplete="current-password" required maxlength={256} />
              <md-filled-button type="submit">Sign in</md-filled-button>
            </fieldset>
          </form>
          {message && (
            <p role="status" className="md-typescale-body-medium">
              {message}
            </p>
          )}
          {!enabled && (
            <p className="md-typescale-body-small muted" id="sign-preview">
              This preview uses sample data. Workspace sign-in needs a connected authentication service.
            </p>
          )}
          <md-outlined-button href="/#tasks">Open the demo workspace</md-outlined-button>
          <details>
            <summary className="md-typescale-label-large">Need access?</summary>
            <p className="md-typescale-body-medium">Ask your organization administrator for an invitation or help resetting your password.</p>
          </details>
        </section>
      </div>
    </main>
  );
}
