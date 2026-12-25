export default function Loading() {
  return <main className="loading" role="status">
    <p>Loading your workspace…</p>
    <div className="skeleton" aria-hidden="true" />
  </main>;
}
