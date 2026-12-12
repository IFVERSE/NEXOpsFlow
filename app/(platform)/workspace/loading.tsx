import { Skeleton } from '@/components/ui/skeleton';

export default function WorkspaceLoading() {
  return <section className="card workspace-state" aria-busy="true">
    <h1>My Workspace</h1>
    <p role="status">Loading workspace…</p>
    <Skeleton width="min(100%, 32rem)" height="5rem" />
  </section>;
}
