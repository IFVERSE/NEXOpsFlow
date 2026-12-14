import Link from 'next/link';
import { WorkspaceGuide } from '@/app/(platform)/workspace/workspace-guide';

const widths = [280, 360, 768, 1024, 1440];

export default function ResponsiveGallery() {
  return <main className="responsive-gallery">
    <h1>Responsive component gallery</h1>
    <p>Local design fixtures for checking workspace cards, controls and dialogs in different containers.</p>
    {widths.map((width) => <section key={width} style={{ inlineSize: width }} className="responsive-sample">
      <h2>{width} px</h2>
      <div className="card workspace-state workspace-index">
        <ul className="workspace-records">
          {['Workspace 1', 'Workspace 2', 'Workspace 3'].map((name) => <li key={name}>
            <h3>{name}</h3>
            <p>Example assignment · Member</p>
            <Link className="btn btn-outline" href="/workspace" prefetch={false}>Open My Workspace</Link>
          </li>)}
        </ul>
      </div>
    </section>)}
    <WorkspaceGuide />
  </main>;
}
