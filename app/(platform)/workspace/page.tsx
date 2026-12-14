import Link from 'next/link';
import { redirect } from 'next/navigation';
import { workspaceMemberships } from '@/lib/workspace-data';
import { WORKSPACE_NAMING_NOTE, WORKSPACES } from '@/lib/workspaces';
import { createWorkspace,switchOrganization } from './onboarding';
import {access as reviewAccess} from '../seo-review/data';
import { WorkspaceState } from './workspace-state';

export default async function WorkspaceIndex({searchParams}:{searchParams:Promise<{setup?:string}>}) {
  const access = await workspaceMemberships();
  if (access.state !== 'ready') return <WorkspaceState state={access.state} />;
  if (access.memberships.length === 1 && !(await searchParams).setup) {
    const workspace = access.memberships[0];
    redirect(`/workspace/${workspace.config.key}?org=${workspace.organizationId}`);
  }
  const {setup}=await searchParams;
  const review=await reviewAccess();
  const { data:identity } = await access.supabase.auth.getUser();
  const displayName = typeof identity.user?.user_metadata.display_name === 'string'
    ? identity.user.user_metadata.display_name.trim()
    : '';
  const {data:organizations}=await access.supabase.from('organization_memberships')
    .select('organization_id,organizations(name)').eq('user_id',access.userId).eq('role','admin');
  return <section className="card workspace-state workspace-index">
    <h1>Welcome{displayName ? ', ' + displayName : ''}</h1>
    <p>Your personal workspace is ready. Open it below or create another workspace for a team.</p>
    {setup&&<p role="alert">{setup==='duplicate'?'This organization already has that workspace type.':setup==='invalid'?'Enter a workspace name and an organization.':'Check your confirmed email and organization permissions, then retry.'}</p>}
    <details open={!access.memberships.length||!!setup}>
      <summary>{access.memberships.length ? 'Create another workspace' : 'Set up a workspace'}</summary>
      <form className="key-form" action={createWorkspace}>
        <input type="hidden" name="submission" value={crypto.randomUUID()}/>
        <label>Organization<select name="tenant">
          <option value="">New organization</option>
          {organizations?.map(row=><option key={row.organization_id} value={row.organization_id}>
            {(Array.isArray(row.organizations)?row.organizations[0]:row.organizations)?.name??row.organization_id}
          </option>)}
        </select></label>
        <label>New organization name<input name="organization_name" maxLength={80}/></label>
        <label>Workspace name<input name="workspace_name" required maxLength={80}/></label>
        <label>Workspace type<select name="template" defaultValue="workspace-7">
          {WORKSPACES.map(w=><option key={w.key} value={w.key}>{w.name}</option>)}
        </select></label>
        <p>Each organization can use each workspace type once. Only enter a new organization name when creating one.</p>
        <button className="btn">Create workspace</button>
      </form>
    </details>
    {access.memberships.length ? <>
      <p>{WORKSPACE_NAMING_NOTE}</p>
      <ul className="workspace-records">
        {access.memberships.map(({ id, config, organizationId, organizationName, role }) => <li key={id}>
          <h2>{config.name}</h2>
          {review.state==='ready' && review.team.id===id && <Link className="btn" href="/seo-review">Review staged files</Link>}
          <Link className="btn" href={'/workspace/websites?workspace='+id}>Manage websites</Link>
          <form action={switchOrganization}><input type="hidden" name="tenant" value={organizationId}/><button className="btn btn-outline">Open organization in Studio</button></form>
          {organizationName && <p>{organizationName}</p>}
          <p>Role · {role}</p>
          <Link prefetch={false} className="btn btn-outline" href={`/workspace/${config.key}?org=${organizationId}`}>Open {config.name}</Link>
          <Link className="btn" href={`/workspace/${config.key}?org=${organizationId}&area=tools`}>Start workflow</Link>
        </li>)}
      </ul>
    </> : <>
      <p>Create a workspace above. To access another organization, ask its administrator to add your account.</p>
      <Link prefetch={false} className="btn btn-outline" href="/knowledge">Open Knowledge Centre</Link>
    </>}
  </section>;
}
