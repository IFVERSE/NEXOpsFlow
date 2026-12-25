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
      <p>{state === 'denied' ? 'You do not have access to this workspace. Open your own workspace or create one, then ask this workspace’s administrator to invite your account if you need access here.' : 'Choose an assigned workspace from the workspace list.'}</p>
      <div className="activation-actions"><Link prefetch={false} className="btn" href="/workspace">Go to My Workspace</Link>
        <Link prefetch={false} className="btn btn-outline" href="/workspace?setup=create">Create a workspace</Link></div>
    </>}
  </section>;
}
