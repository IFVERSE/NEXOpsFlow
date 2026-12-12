import { Skeleton } from '@/components/ui/skeleton';

export default function KnowledgeLoading() {
  return <section className="card knowledge-page workspace-area-card" aria-busy="true">
    <h1>Knowledge Centre</h1>
    <p role="status">Loading Knowledge Centre…</p>
    <Skeleton width="min(100%, 32rem)" height="3rem" />
  </section>;
}
