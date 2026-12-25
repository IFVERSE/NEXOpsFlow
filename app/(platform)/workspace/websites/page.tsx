import Link from 'next/link';
import {workspaceMemberships} from '@/lib/workspace-data';
import {WorkspaceState} from '../workspace-state';
import {registerWebsite,verifyWebsite,switchOrganization} from '../onboarding';

const messages:Record<string,string>={
  created:'Workspace created. Register the exact hostname you want to verify.',
  invalid:'Enter a public hostname without a path, port or credentials.',
  registered:'Website registered. Add the DNS record below to prove ownership.',
  duplicate:'This website is already registered in this workspace.',
  verified:'DNS ownership confirmed for 30 days.',
  pending:'Proof not found. Check the TXT value and public A or AAAA records, then retry after DNS propagation.',
  wait:'Wait at least 30 seconds before checking again.',
  failed:'Could not complete this action. Check your workspace permissions.',
  unavailable:'The verification service is unavailable. Try again later.'
};

export default async function Websites({searchParams}:{searchParams:Promise<{workspace?:string;status?:string}>}){
  const session=await workspaceMemberships();
  if(session.state!=='ready') return <WorkspaceState state={session.state}/>;
  const query=await searchParams;
  const team=session.memberships.find(m=>m.id===query.workspace);
  if(!team) return <WorkspaceState state="denied"/>;
  const {data,error}=await session.supabase.from('website_assets')
    .select('id,domain,challenge,verified_until').eq('workspace_id',team.id).order('domain');
  if(error) return <WorkspaceState state="unavailable"/>;
  const admin=team.role==='admin';
  return <section className="key-page">
    <header className="key-heading"><div>
      <Link href="/workspace">My Workspace</Link>
      <h1>Website ownership</h1><p>{team.organizationName} · {team.config.name}</p>
    </div>
    <form action={switchOrganization}>
      <input type="hidden" name="tenant" value={team.organizationId}/>
      <button className="btn btn-outline">Open organization in Studio</button>
    </form></header>
    {messages[query.status??'']&&<p role="status">{messages[query.status??'']}</p>}
    {admin?<form action={registerWebsite} className="card key-form p-5">
      <input type="hidden" name="workspace" value={team.id}/>
      <label>Website domain<input name="domain" required autoCapitalize="none" autoComplete="off" maxLength={255} placeholder="www.example.com"/></label>
      <p>Register each hostname separately. Adding a site does not start a scan or publish a change.</p>
      <button className="btn">Add website</button>
    </form>:<p>Workspace administrators can add and verify websites.</p>}
    {!data.length&&<p>No websites registered in this workspace.</p>}
    {data.map(site=>{
      const active=site.verified_until&&Date.parse(site.verified_until)>Date.now();
      return <article key={site.id} className="card key-form p-5 min-w-0" style={{overflowWrap:'anywhere'}}>
        <h2>{site.domain}</h2>
        <strong>{active?'Verified until '+new Date(site.verified_until).toUTCString():site.verified_until?'Verification expired':'Pending verification'}</strong>
        {admin&&<details open={!active}>
          <summary>{active?'Renew ownership':'DNS verification instructions'}</summary>
          <p>At your DNS provider, create a TXT record with this full name and value. If your provider appends the zone, enter only the part before the zone.</p>
          <p>Record name</p><code>_nexopsflow.{site.domain}</code>
          <p>TXT value</p><code>nexopsflow-verification={site.challenge}</code>
          <p>Save the record and wait for DNS propagation. After confirmation you can remove the used value. Renewal uses a new value.</p>
          <form action={verifyWebsite}>
            <input type="hidden" name="workspace" value={team.id}/>
            <input type="hidden" name="asset" value={site.id}/>
            <button className="btn">Verify DNS</button>
          </form>
        </details>}
      </article>;
    })}
    <Link className="btn btn-outline" href={'/workspace/'+team.config.key+'?org='+team.organizationId}>Open workspace</Link>
  </section>;
}
