import Link from 'next/link';
import { RetryWorkspace } from './retry-workspace';

export function WorkspaceState({ state }: { state: 'signed-out' | 'unavailable' | 'denied' | 'ambiguous' }) {
  return <section className="card workspace-state">
    <h1>{state === 'denied' ? 'Workspace access denied' : 'My Workspace'}</h1>
    {state === 'signed-out' ? <>
      <p>Sign in to access your assigned workspaces.</p>
      <Link prefetch={false} className="btn" href="/sign-in">Sign in</Link>
    </> : state === 'unavailable' ? <>
      <p role="alert">Workspaces could not be loaded. Try again.</p>
      <RetryWorkspace />
    </> : <>
      <p>{state === 'denied' ? 'You need a workspace assignment to open this page. Create your first workspace or ask an organization administrator to add you.' : 'Choose an assigned workspace from the workspace list.'}</p>
      <Link prefetch={false} className="btn" href="/workspace">Open My Workspace and get started</Link>
    </>}
  </section>;
}
