import Link from 'next/link';
import { workspaceMemberships } from '@/lib/workspace-data';
import { WORKSPACE_NAMING_NOTE } from '@/lib/workspaces';
import { WorkspaceState } from './workspace-state';

export default async function WorkspaceIndex() {
  const access = await workspaceMemberships();
  if (access.state !== 'ready') return <WorkspaceState state={access.state} />;
  return <section className="card workspace-state workspace-index">
    <h1>My Workspace</h1>
    {access.memberships.length ? <>
      <p>{WORKSPACE_NAMING_NOTE}</p>
      <ul className="workspace-records">
        {access.memberships.map(({ id, config, organizationId, organizationName, role }) => <li key={id}>
          <h2>{config.name}</h2>
          {config.key === 'workspace-7' && role !== 'member' && <Link className="btn" href="/seo-review">Review Examtice files</Link>}
          {organizationName && <p>{organizationName}</p>}
          <p>Role · {role}</p>
          <Link prefetch={false} className="btn btn-outline" href={`/workspace/${config.key}?org=${organizationId}`}>Open {config.name}</Link>
          <Link className="btn" href={`/workspace/${config.key}?org=${organizationId}&area=tools`}>Start workflow</Link>
        </li>)}
      </ul>
    </> : <>
      <p>You have no workspace assignments. Ask your organization administrator to add you to a workspace.</p>
      <Link prefetch={false} className="btn btn-outline" href="/knowledge">Open Knowledge Centre</Link>
    </>}
  </section>;
}
