import Link from 'next/link';
import { workspaceMemberships } from '@/lib/workspace-data';
import { WorkspaceState } from './workspace-state';
import {access as reviewAccess} from '../seo-review/data';

const titles = { tasks:'Tasks & Workflow', deliverables:'Deliverables', performance:'Performance' };

export default async function WorkspaceOverview({section}:{section:keyof typeof titles}) {
  const access = await workspaceMemberships();
  if (access.state !== 'ready') return <WorkspaceState state={access.state}/>;
  const {supabase,memberships} = access;
  const review=await reviewAccess();
  const ids = memberships.map(m=>m.id);
  const area = section==='tasks' ? 'my-tasks' : section==='deliverables' ? 'deliverables' : 'overview';
  const [tasks,outputs,runs] = await Promise.all([
    supabase.from('tasks').select('id,title,status,workspace_id').in('workspace_id',ids)
      .eq('assigned_to',access.userId).order('priority',{ascending:false}).limit(100),
    supabase.from('deliverables').select('id,title,status,workspace_id').in('workspace_id',ids)
      .order('created_at',{ascending:false}).limit(100),
    supabase.from('workflow_runs').select('id,status,execution_deliverables(title,content)')
      .order('created_at',{ascending:false}).limit(50),
  ]);
  const rows = section==='tasks' ? tasks.data : outputs.data;
  return <section className="key-page">
    <h1>{titles[section]}</h1>
    {review.state==='ready' && <Link className="btn" href="/seo-review">Staged files and agent approvals</Link>}
    <nav className="flex flex-wrap gap-3">
      <Link href="/workspace" className="btn">Workspace workflows</Link>
      <Link href="/#requests" className="btn btn-outline">Request Centre</Link>
      <Link href={'/#'+section} className="btn btn-outline">Studio {section}</Link>
    </nav>
    {!ids.length && <p>No assigned workspaces. Contact your organization administrator.</p>}
    {ids.length>0 && (tasks.error || outputs.error) && <p role="alert">Workspace records unavailable. Reload to retry.</p>}
    {memberships.map(m=>{
      const items = rows?.filter(row=>row.workspace_id===m.id);
      return <article key={m.id} className="card key-form p-5">
        <h2><Link href={'/workspace/'+m.config.key+'?org='+m.organizationId+'&area='+area}>{m.config.name} · {m.organizationName}</Link></h2>
        {section==='performance' ? <p>{tasks.data?.filter(t=>t.workspace_id===m.id).length ?? '—'} assigned tasks · {items?.length ?? '—'} deliverables</p>
          : items?.length===0 ? <p>No recent {section}.</p> : items?.map(item=><p key={item.id}>{item.title} · {item.status}</p>)}
        <Link className="btn btn-outline" href={'/workspace/'+m.config.key+'?org='+m.organizationId+'&area=tools'}>Open agent workflows</Link>
      </article>;
    })}
    <p>Showing up to 100 recent workspace records per category.</p>
    <section className="card key-form p-5"><h2>Request Centre · latest 50 runs</h2>
      {runs.error ? <p role="alert">Run history unavailable.</p> : !runs.data?.length ? <p>No runs recorded.</p> :
        section==='deliverables' ? runs.data.map(run=>run.execution_deliverables.map(d=>
          <details key={run.id}><summary>{d.title} · {run.id.slice(0,8)}</summary><p className="whitespace-pre-wrap">{d.content}</p></details>))
        : ['queued','running','succeeded','failed'].map(status=>
          <p key={status}>{status} · {runs.data.filter(run=>run.status===status).length}</p>)}
    </section>
  </section>;
}
