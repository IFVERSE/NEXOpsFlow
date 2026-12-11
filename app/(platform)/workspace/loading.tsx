export default function WorkspaceLoading() {
  return <section className="card workspace-state" aria-busy="true">
    <h1>My Workspace</h1>
    <p role="status">Loading workspace…</p>
    <div className="workspace-skeleton" aria-hidden="true" />
    <div className="workspace-skeleton" aria-hidden="true" />
  </section>;
}
