import Link from 'next/link';
import { workspaceMemberships } from '@/lib/workspace-data';
import { WorkspaceState } from './workspace-state';

export default async function WorkspaceIndex() {
  const access = await workspaceMemberships();
  if (access.state !== 'ready') return <WorkspaceState state={access.state} />;
  return <section className="card workspace-state workspace-index">
    <h1>My Workspace</h1>
    {access.memberships.length ? <>
      <p>Workspace names are provisional.</p>
      <ul className="workspace-records">
        {access.memberships.map(({ id, config, organizationId, role }) => <li key={id}>
          <h2>{config.name}</h2>
          <p>Role · {role}</p>
          <Link className="btn btn-outline" href={`/workspace/${config.key}?org=${organizationId}`}>Open {config.name}</Link>
        </li>)}
      </ul>
    </> : <>
      <p>You have no workspace assignments. Ask your organization administrator to add you to a workspace.</p>
      <Link className="btn btn-outline" href="/knowledge">Open Knowledge Centre</Link>
    </>}
  </section>;
}
