'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { command } from './agent';

type Run = { id:string; text:string; type:string; status:string; queue?:string };
type Detail = {
  id:string; status:string; owner:boolean; website?:string; queue?:string;
  tasks:{key:string; title:string; kind:string; status:string; attempts:number}[];
  questions:{id:string; question:string; options:string[]}[];
  approvals:{id:string; status:string; hash:string; risk:string; subject?:Record<string,unknown>; next_steps?:string[]; note?:string}[];
  deliverables:{id:string; title:string; content:unknown; version:number}[];
  events:{type:string; ts:number}[];
};
const labels: Record<string,string> = {
  general:'Human task and report', content_brief:'Content brief with Groq',
  seo_audit:'Website SEO audit', monitor:'Website check',
};
const pretty = (s:string) => s.replaceAll('_',' ');

export default function AgentPanel({workspace, role, area,sites=[]}:{workspace:string; role:string; area:string;sites?:{id:string;domain:string}[]}) {
  const [runs,setRuns] = useState<Run[]>([]);
  const [detail,setDetail] = useState<Detail>();
  const [selected,setSelected] = useState('');
  const [kind,setKind] = useState('general');
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [reply,setReply] = useState('');
  const submission = useRef('');
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    try {
      const list = await command(workspace,{action:'list'});
      if (list.error) throw Error(list.error);
      const rows:Run[] = list.data.runs;
      rows.sort((a,b)=>Number(b.status==='needs_approval')-Number(a.status==='needs_approval'));
      const id = rows.find(r=>r.id===selected)?.id ?? rows[0]?.id;
      const next = id ? await command(workspace,{action:'view',request:id}) : undefined;
      if (next?.error) throw Error(next.error);
      if (current === generation.current) { setRuns(rows); setDetail(next?.data); }
    } catch (err) {
      if (current === generation.current) { setError((err as Error).message); setDetail(undefined); setRuns([]); }
    } finally { if (current === generation.current) setLoading(false); }
  },[workspace,selected]);
  useEffect(() => {
    void refresh();
    return () => { generation.current++; };
  },[refresh]);
  useEffect(() => {
    if (busy || error || !runs.some(r=>['planned','running'].includes(r.status) || ['queued','leased'].includes(r.queue ?? ''))) return;
    const timer = setTimeout(refresh,5000);
    return () => clearTimeout(timer);
  },[refresh,runs,busy,error]);

  async function act(input:Record<string,string|boolean>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await command(workspace,{request:detail?.id ?? '',...input});
      if (result.error) throw Error(result.error);
      if (input.action === 'ask') setReply(result.data.reply);
      else if (input.action === 'export') {
        const href = URL.createObjectURL(new Blob([JSON.stringify(result.data,null,2)],{type:'application/json'}));
        const link = document.createElement('a');
        link.href = href;
        link.download = `nexopsflow-approved-plan-${detail?.id ?? 'workflow'}.json`;
        link.click();
        window.setTimeout(()=>URL.revokeObjectURL(href),1000);
        setReply('Approved implementation plan downloaded. Review and deploy it through your website repository.');
        await refresh();
      }
      else if (input.action === 'create') {
        submission.current = '';
        setReply('');
        setDetail(undefined);
        setSelected(result.data.id);
      } else await refresh();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  const canAct = detail?.owner || role === 'admin';
  const actionForm = (action:string,target:string,label:string,options:string[]=[]) =>
    <form key={target} className="key-form" onSubmit={event=>{
      event.preventDefault();
      void act({action,target,value:String(new FormData(event.currentTarget).get('value')),consent:action==='ask'});
    }}>
      <label>{label}{options.length ? <select name="value">{options.map(o=><option key={o}>{o}</option>)}</select> :
        <textarea name="value" required maxLength={action==='answer'?64000:2000} />}</label>
      <button className="btn btn-outline" disabled={busy}>{action==='ask'?'Ask Groq':'Submit'}</button>
    </form>;

  return <section className="card key-form p-5 min-w-0" aria-label="Agent workflows">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2>Agent workflows</h2>
      <button className="btn btn-outline" disabled={busy} onClick={()=>{setError('');void refresh();}}>Refresh workflows</button>
    </div>
    {area==='tools' && <form className="key-form" onChange={()=>{submission.current='';}} onSubmit={event=>{
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      submission.current ||= crypto.randomUUID();
      void act({action:'create',kind,submission:submission.current,value:String(form.get('value')),consent:form.has('consent'),
        ...(form.has('asset')?{asset:String(form.get('asset'))}:{})});
    }}>
      <label>Workflow<select value={kind} onChange={e=>setKind(e.target.value)}>
        {Object.entries(labels).filter(([k])=>(role==='admin'&&sites.length>0)||['general','content_brief'].includes(k))
          .map(([k,label])=><option key={k} value={k}>{label}</option>)}
      </select></label>
      {role==='admin'&&!sites.length&&<p>Verify a website to enable site checks.</p>}
      {['monitor','seo_audit'].includes(kind)&&<label>Verified website<select name="asset" required>
        {sites.map(site=><option key={site.id} value={site.id}>{site.domain}</option>)}
      </select></label>}
      <label>Requested outcome<textarea name="value" minLength={3} maxLength={2000} required /></label>
      {kind!=='general' && <label key={kind}><input type="checkbox" required name="consent" />
        {kind==='content_brief'?'Send this topic to Groq for a draft. Exclude sensitive information.'
          :'I authorize a check of the selected website (up to 20 pages).'}</label>}
      <button className="btn" disabled={busy}>Start workflow</button>
    </form>}
    {error && <p role="alert">{error}</p>}
    {(busy||loading) && <p role="status">Contacting the worker…</p>}
    {!loading && !error && !runs.length && <p>No workflows yet. Start one from Tools.</p>}
    {!!runs.length && <p>{runs.filter(run=>run.status==='needs_approval').length} awaiting approval · {runs.length} recent workflows</p>}
    {!!runs.length && <label>Recent workflows<select disabled={busy} value={detail?.id ?? selected} onChange={e=>{
      setDetail(undefined); setSelected(e.target.value); setReply(''); setError('');
    }}>{runs.map(run=><option key={run.id} value={run.id}>{pretty(run.status)} · {run.text.slice(0,90)}</option>)}</select></label>}
    {detail && <div key={detail.id} className="grid gap-4 min-w-0">
      {detail.queue && <p role="status">Worker queue: <strong>{pretty(detail.queue)}</strong>{detail.queue==='leased'?' - a worker has claimed this request.':' - waiting for a worker.'}</p>}
      {detail.website && <p>Verified website: <a href={detail.website} target="_blank" rel="noreferrer">{detail.website}</a></p>}
      <h3>{labels[runs.find(r=>r.id===detail.id)?.type ?? '']} · {pretty(detail.status)}</h3>
      {detail.tasks.map(t=><div key={t.key}>
        <strong>{t.title}</strong> · {pretty(t.status)} · Attempts {t.attempts}
        {canAct && t.status==='waiting_human' && actionForm('complete',t.key,'Evidence of completed work')}
        {canAct && t.kind==='agent' && t.status==='failed' &&
          <button className="btn btn-outline" disabled={busy} onClick={()=>act({action:'retry',target:t.key})}>Retry step</button>}
      </div>)}
      {canAct && detail.questions.map(q=>actionForm('answer',q.id,q.question,q.options))}
      <h3>Workflow deliverables</h3>
      {!detail.deliverables.length && <p>No recorded output yet.</p>}
      {detail.deliverables.map(d=><details key={d.id}>
        <summary>{d.title} · v{d.version}</summary>
        <pre className="whitespace-pre-wrap break-all max-h-96 overflow-auto">{typeof d.content==='string'?d.content:JSON.stringify(d.content,null,2)}</pre>
      </details>)}
      {detail.approvals.map(a=><div key={a.id}>
        <p>Decision · {a.status} · {a.risk} risk</p>
        {a.note&&<p>{a.note}</p>}
        {a.status==='pending' && (a.subject ? <>
          <h4>Proposed work</h4>
          <pre className="whitespace-pre-wrap break-all max-h-96 overflow-auto">{JSON.stringify(a.subject,null,2)}</pre>
          <p>After approval · {a.next_steps?.join(', ') || 'Continue workflow'}</p>
          <p>Approval releases the next step. External publication still requires a human.</p>
          <details><summary>Revision fingerprint</summary><code className="break-all">{a.hash}</code></details>
        </> : <p role="alert">Verified proposal unavailable. Refresh before deciding.</p>)}
        {role!=='member' && a.status==='pending' && a.subject && <form key={a.hash} className="key-form" onSubmit={event=>{
          event.preventDefault();
          const submitter=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
          void act({action:'decide',target:a.id,digest:a.hash,approval:submitter?.value==='approve',
            value:String(new FormData(event.currentTarget).get('value'))});
        }}>
          <label><input type="checkbox" required/> I reviewed this proposal and its next step.</label>
          <label>Review note<input name="value" required pattern=".*\S.*" maxLength={2000}/></label>
          <button className="btn" value="approve" disabled={busy}>Approve reviewed version</button>
          <button className="btn btn-outline" value="reject" disabled={busy}>Reject</button>
        </form>}
        {a.status==='approved' && runs.find(r=>r.id===detail.id)?.type==='seo_audit' && <button className="btn btn-outline" disabled={busy} onClick={()=>void act({action:'export',target:a.id,digest:a.hash})}>Download approved implementation plan</button>}
      </div>)}
      <details><summary>Audit history</summary>{detail.events.map((ev,i)=>
        <p key={i}>{new Date(ev.ts*1000).toLocaleString()} · {ev.type}</p>)}</details>
      {actionForm('ask','chat','Send a question and this workflow summary to Groq')}
      {reply && <p role="status" className="whitespace-pre-wrap">{reply}</p>}
      {canAct && !['completed','cancelled'].includes(detail.status) &&
        <button className="btn btn-outline" disabled={busy} onClick={()=>{
          if (window.confirm('Cancel this workflow?')) void act({action:'cancel'});
        }}>Cancel workflow</button>}
    </div>}
  </section>;
}
