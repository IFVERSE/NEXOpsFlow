import Link from 'next/link';

export default function WorkspaceIndex() {
  return <section className="card">
    <h1>My Workspace</h1>
    <p>Sign in to access your assigned workspaces.</p>
    <Link className="btn btn-outline" href="/sign-in">Sign in</Link>
  </section>;
}
