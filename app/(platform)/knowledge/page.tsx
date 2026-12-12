import Link from 'next/link';
import { WorkspaceGuide } from '../workspace/workspace-guide';

export default function KnowledgePage() {
  return <section className="card knowledge-page">
    <h1>Knowledge Centre</h1>
    <p>Find your assigned work in My Workspace. Use Request Centre to submit an operational request and check the workflow result.</p>
    <Link prefetch={false} href="/workspace" className="btn">Open My Workspace</Link>
    <WorkspaceGuide />
  </section>;
}
