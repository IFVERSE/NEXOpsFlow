import Link from 'next/link';
import {createHash} from 'node:crypto';
import { WorkspaceState } from '../workspace/workspace-state';
import { access, problem, technical } from './data';
import { review } from './actions';
import AgentPanel from '../workspace/agent-panel';
import Queue, { Findings } from './queue';
import Report from './report';
import {redirect} from 'next/navigation';
import defaultProduct from '@/backend/intelligence/nexops/default_product.json';

const messages: Record<string,string> = {
  saved:'Revision recorded.', unsaved:'Save your correction separately before reviewing.',
  failed:'Review rejected. Refresh and check the revision, permissions, evidence and live checks.',
  invalid:'Check syntax, sample data and possible credentials before saving.'
};
const robots = `User-agent: *
Allow: /
Disallow: /dashboard/
Disallow: /auth/
Disallow: /api/
Disallow: /admin/
Disallow: /subscriptions/payment/
Disallow: /newsletter/unsubscribe
Disallow: /unsubscribe

Sitemap: ${defaultProduct.canonical_url}sitemap.xml
`;

export default async function Page({searchParams}:{searchParams:Promise<{file?:string;result?:string;fix?:string;view?:string}>}) {
  const session=await access();
  const query=await searchParams;
  const reportView=query.view==='report';
  if(reportView&&session.state==='signed-out') redirect('/sign-in?returnTo=seo-report');
  if(session.state!=='ready') return <WorkspaceState state={session.state}/>;
  const db=session.supabase;
  const agents=query.view==='agents';
  const navigation=<nav aria-label="Review centre" className="flex flex-wrap gap-2">
    <Link href="/seo-review" className={agents||reportView||query.file?'btn btn-outline':'btn'}>All files</Link>
    <Link href="/seo-review?view=report" className={reportView?'btn':'btn btn-outline'}>Release report</Link>
    <Link href="/seo-review?view=agents" className={agents?'btn':'btn btn-outline'}>Agent workflows</Link>
    <Link href="/#deliverables" className="btn btn-outline">Studio deliverables</Link>
  </nav>;
  if(reportView) return <section className="key-page">
    <h1>Examtice · SEO release report</h1>{navigation}
    <Report/>
  </section>;
  if(agents) return <section className="key-page">
    <h1>Examtice · Agent review</h1>{navigation}
    <p>Choose an Engineering workflow. Review its tasks, deliverables and history before deciding a pending action. File handoff requires separate approval.</p>
    <AgentPanel workspace={session.team.id} role={session.team.role} area="deliverables"/>
  </section>;
  const {data:files,error}=await db.from('seo_candidates').select('*').eq('workspace_id',session.team.id).order('path');
  if(error) return <WorkspaceState state="unavailable"/>;
  if(!files?.length) return <>{navigation}<p>No files staged.</p></>;
  files.sort((a,b)=>Number(technical.includes(b.path))-Number(technical.includes(a.path)));
  if(!query.file){
    const items=await Promise.all(files.map(async row=>{
      const path:string=row.path;
      const isTech=technical.includes(path);
      const group=isTech?'Crawling and indexing':path.startsWith('pages/')?'Pages and routing':
        path.startsWith('components/')?'Components':path.startsWith('lib/')?'Data and metadata':'Configuration and guides';
      const issue=problem(path,row.content);
      let label=issue?'Needs correction':'Manual review';
      let summary=issue||row.note||'Review compatibility with the private site before merging.';
      if(isTech){
        const {data:c,error}=await db.from('seo_checks').select('checked_at,report').eq('candidate',row.id)
          .eq('revision',row.revision).order('id',{ascending:false}).limit(1).maybeSingle();
        label=error?'Check unavailable':!c?'Awaiting checks':Date.now()-Date.parse(c.checked_at)>86400000?'Check expired':
          c.report.ready&&!issue?'Ready for review':'Needs correction';
        if(c?.report.pages.length) summary=c.report.pages.length+' pages checked · '+c.report.issues.length+' findings. '+summary;
      }
      if(row.state!=='staged') label=({approved:'Approved for handoff',changes_requested:'Changes requested',pushed:'Push reported'} as Record<string,string>)[row.state];
      else if(row.editor===session.userId) label='Another reviewer needed';
      return {id:row.id,path,revision:row.revision,changed:row.original!==row.content,group,label,summary};
    }));
    return <section className="key-page" style={{overflowWrap:'anywhere'}}>
      <h1>Examtice · Review centre</h1>{navigation}
      <p>Compare proposed changes with the original upload and recorded checks. Approval unlocks a private handoff. Deployment stays with the site developer.</p>
      <Queue items={items}/>
    </section>;
  }
  const f=files.find(row=>row.id===query.file);
  if(!f) return <>{navigation}<p role="alert">File unavailable. Select a current revision.</p></>;
  const [checks,history]=await Promise.all([
    db.from('seo_checks').select('*').eq('candidate',f.id).order('id',{ascending:false}).limit(1),
    db.from('seo_reviews').select('revision,state,note,created_at').eq('candidate',f.id).order('id',{ascending:false})
  ]);
  if(checks.error||history.error) return <WorkspaceState state="unavailable"/>;
  const check=checks.data[0];
  const report=check?.report;
  const current=check?.revision===f.revision;
  const issue=problem(f.path,f.content);
  const expired=current&&Date.now()-Date.parse(check.checked_at)>86400000;
  const blocked=issue||f.editor===session.userId||f.state!=='staged'||(technical.includes(f.path)&&(!current||!report?.ready||expired));
  const fix=query.fix==='robots'&&f.path===technical[0];
  return <section className="card" style={{padding:'clamp(12px,3vw,32px)',overflowWrap:'anywhere'}}>
    <h1>Examtice · SEO review</h1>
    {navigation}
    <p>{files.length} files staged · {files.filter(row=>row.state==='approved').length} approved · Private repository handoff</p>
    <p>Start with robots.txt and sitemap.xml. Approval enables export. Your supervisor controls the private repository and deployment.</p>
    <div style={{display:'flex',flexWrap:'wrap',gap:24,marginTop:20}}>
      <nav aria-label="Staged files" style={{flex:'1 1 240px'}}>
        {files.map(row=><Link key={row.id} href={'/seo-review?file='+row.id} aria-current={row.id===f.id?'page':undefined}
          style={{display:'block',padding:10,borderLeft:row.id===f.id?'4px solid currentColor':'4px solid transparent'}}>
          <strong>{row.path}</strong><br/><small>v{row.revision} · {row.state.replaceAll('_',' ')}</small>
        </Link>)}
      </nav>
      <article style={{flex:'3 1 430px',minWidth:0}}>
        <h2>{f.path} · v{f.revision}</h2>
        <p role="status">{messages[query.result??'']}</p>
        <p>{f.note}</p>
        {expired&&<p role="alert">Live check expired. A fresh passing check is required.</p>}
        {report?.pages?.length>0&&<Findings key={f.id} pages={report.pages}/>}
        {issue&&<p role="alert">{issue}</p>}
        {!technical.includes(f.path)&&<p>Pages Router pack. Merge manually. Verify PracticeTestUI, logo, OG image, analytics and data sources in the private build.</p>}
        {technical.includes(f.path)&&!current&&<p>Waiting for live checks. Refresh for results.</p>}
        {check&&<>
          <h3>{current?'Live comparison':'Previous check'} · {check.checked_at.slice(0,16).replace('T',' ')} UTC</h3>
          <p>{report.matches?'Matches live text':'Different from live text'} · {report.ready?'Checks passed':'Needs correction'}</p>
          {report.removed&&<p>{report.liveCount} live · {report.count} proposed · {report.removed.length} omitted · {report.added.length} new</p>}
          {report.issues.slice(0,3).map((i:string)=><p key={i}>{i}</p>)}
          <details><summary>All findings and page results</summary><pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(report,null,2)}</pre></details>
          <details><summary>Live response</summary><pre style={{whiteSpace:'pre-wrap'}}>{check.live_content}</pre></details>
        </>}
        <details><summary>Original upload</summary><pre style={{whiteSpace:'pre-wrap'}}>{f.original}</pre></details>
        {f.path===technical[0]&&f.revision===1&&<Link className="btn btn-outline" href={'/seo-review?file='+f.id+'&fix=robots'}>Preview protected rules</Link>}
        {technical.includes(f.path)&&<details>
          <summary>Private repository handoff</summary>
          <p>Supervisor · Save the <a href="/examtice-review.yml.txt" download="examtice-review.yml">workflow template</a> in .github/workflows on the default branch. Enable GitHub Actions pull requests. Check for generated metadata routes before adding static files.</p>
          <p>Copy the approved ZIP’s public file to the private nexops-inbox branch. Run Examtice SEO review on the default branch with its filename and the approved hash. Review the preview and merge separately.</p>
          {f.state==='approved'&&<code>SHA-256 {createHash('sha256').update(f.content).digest('hex')}</code>}
        </details>}
        {fix&&<p>Proposed origin rules preserve exclusions and leave managed AI controls at the edge. Verify edge settings before release.</p>}
        <form action={review} key={f.id+f.revision+String(fix)} style={{display:'grid',gap:12,marginBlock:16}}>
          <input type="hidden" name="id" value={f.id}/><input type="hidden" name="revision" value={f.revision}/>
          <label>Candidate source<textarea name="content" required spellCheck={false} rows={18} defaultValue={fix?robots:f.content}
            style={{width:'100%',display:'block',fontFamily:'monospace',padding:12}}/></label>
          <textarea name="reason" required minLength={3} maxLength={2000} aria-label="Review note" placeholder="Review note or full GitHub commit URL for a completed push"/>
          <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
            <button className="btn btn-outline" name="decision" value="edit">Save correction</button>
            <button className="btn btn-outline" name="decision" value="changes_requested">Request changes</button>
            <button className="btn" disabled={Boolean(blocked)} name="decision" value="approved">Approve v{f.revision} for handoff</button>
            {f.state==='approved'&&<>
              <a className="btn" href={'/seo-review/export?id='+f.id+'&revision='+f.revision}>Download approved ZIP</a>
              <button className="btn btn-outline" name="decision" value="pushed">Record reported push</button>
            </>}
          </div>
        </form>
        {f.editor===session.userId&&<p>Another reviewer must approve your edits.</p>}
        <h3>Review history</h3>
        {!history.data.length&&<p>No decisions recorded.</p>}
        {history.data.map(row=><p key={row.revision}>v{row.revision} · {row.state} · {row.note}</p>)}
      </article>
    </div>
  </section>;
}
