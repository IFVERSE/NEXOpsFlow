'use client';

export default function WorkspaceError({ retry }: { retry: () => void }) {
  return <section className="card workspace-state">
    <h1>My Workspace</h1>
    <p role="alert">Something went wrong while opening the workspace.</p>
    <button className="btn btn-outline" type="button" onClick={retry}>Try again</button>
  </section>;
}
