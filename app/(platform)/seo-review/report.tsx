import Link from 'next/link';
import {WorkspaceState} from '../workspace/workspace-state';
import {access,technical} from './data';
import {Findings} from './queue';

type Finding={code:string;severity:string;urls:string[];recommendation?:string;explanation?:string};
const snippet='<a href="https://nexopsflow.vercel.app/seo-review?view=report" target="_blank" rel="noopener noreferrer">Review Examtice SEO</a>';

export default async function Report(){
  const session=await access();
  if(session.state!=='ready') return <WorkspaceState state={session.state}/>;
  const db=session.supabase;
  const [audit,files]=await Promise.all([
    db.from('seo_audit_reports').select('id,captured_at,digest,report').eq('workspace_id',session.team.id)
      .order('captured_at',{ascending:false}).limit(1),
    db.from('seo_candidates').select('id,path,revision,state,note').eq('workspace_id',session.team.id)
      .in('path',technical).order('path')
  ]);
  if(audit.error||files.error) return <WorkspaceState state="unavailable"/>;
  const latest=audit.data[0];
  const checks=await Promise.all(files.data.map(async file=>{
    const revision=file.state==='approved'?file.revision-1:file.revision;
    const {data,error}=await db.from('seo_checks').select('checked_at,report').eq('candidate',file.id)
      .eq('revision',revision).order('id',{ascending:false}).limit(1);
    return {file,check:data?.[0],error};
  }));
  return <div className="grid gap-5" style={{overflowWrap:'anywhere'}}>
    <section className="card grid gap-3 p-5">
      <h2>Live site audit</h2>
      {!latest?<p>No completed audit has been imported yet.</p>:<>
        <p>{latest.report.target} · {latest.report.groups.join(', ')} · {new Date(latest.captured_at).toUTCString()}</p>
        <h3>{latest.report.checked.length} pages checked · {latest.report.exit_code===0?'Quality gate passed':'Quality gate failed'}</h3>
        {latest.report.findings.map((finding:Finding,i:number)=><details key={i} open>
          <summary><strong>{finding.code.replaceAll('_',' ')} · {finding.severity}</strong> · {finding.urls.length} affected</summary>
          <p>{finding.explanation} {finding.recommendation}</p>
          <ul>{finding.urls.map(url=><li key={url}>{url}</li>)}</ul>
        </details>)}
        <details><summary>Audit evidence</summary>
          <p>Original CLI file SHA-256 · {latest.digest}</p>
          <pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(latest.report,null,2)}</pre>
        </details>
      </>}
    </section>
    <section className="grid gap-3">
      <h2>Files awaiting review</h2>
      <p>These checks compare the staged files with public responses. A passing file check does not clear page findings or confirm deployment.</p>
      {!checks.length&&<p>No technical files staged.</p>}
      {checks.map(({file,check,error})=>{
        const report=check?.report;
        const expired=check&&Date.now()-Date.parse(check.checked_at)>86400000;
        return <article key={file.id} className="card grid gap-2 p-5">
          <h3>{file.path} · v{file.revision}</h3>
          <strong>{file.state==='pushed'?'Push reported':file.state.replaceAll('_',' ')} · {error?'Check unavailable':!check?'Awaiting check':expired?'Check expired':report.ready?'Checks passed':'Needs correction'}</strong>
          <p>{file.note}</p>
          {check&&<p>{new Date(check.checked_at).toUTCString()} · {report.issues.length} findings</p>}
          {!!report?.pages.length&&<Findings pages={report.pages}/>}
          <Link href={'/seo-review?file='+file.id} className="btn">Review {file.path}</Link>
        </article>;
      })}
    </section>
    <section className="card grid gap-3 p-5">
      <h2>Developer handoff</h2>
      <ol className="list-decimal pl-5">
        <li>Compare each candidate with its original upload and live response. Resolve page headings, titles and canonical findings in the relevant templates.</li>
        <li>Keep managed crawler policies at the edge. Check for dynamically generated robots and sitemap routes before adding static files.</li>
        <li>Save corrections and wait for fresh checks. A different reviewer must approve edited revisions. Download each approved ZIP from its file page.</li>
        <li>Follow the private repository handoff on that page. Verify the SHA-256, inspect the preview, then merge through the site’s deployment process.</li>
        <li>Record the commit URL and compare the deployed responses with the approved content. Run the audit again after deployment.</li>
      </ol>
      <details><summary>Add the review link to the Examtice developer dashboard</summary>
        <pre style={{whiteSpace:'pre-wrap'}}>{snippet}</pre>
        <p>Use a normal link inside the staff dashboard. Each reviewer signs in to NEXOpsFlow with their own account.</p>
      </details>
    </section>
  </div>;
}
