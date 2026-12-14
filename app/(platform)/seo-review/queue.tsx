'use client';

import Link from 'next/link';
import {useState} from 'react';

type Item = {id:string;path:string;revision:number;label:string;group:string;summary:string;changed:boolean};
const groups=['Crawling and indexing','Pages and routing','Components','Data and metadata','Configuration and guides'];

export default function Queue({items}:{items:Item[]}) {
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('All files');
  const options=['All files','Revised',...new Set(items.map(row=>row.label))];
  const matches=(row:Item,key:string)=>key==='All files'||(key==='Revised'?row.changed:row.label===key);
  const visible=items.filter(row=>matches(row,filter)&&[row.path,row.summary,row.group].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="grid gap-5">
    <div className="key-form">
      <label>Find a file or change<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search paths and review notes"/></label>
      <div className="flex flex-wrap gap-2">
        {options.map(key=><button key={key} type="button" aria-pressed={filter===key} className={filter===key?'btn':'btn btn-outline'} onClick={()=>setFilter(key)}>
          {key} · {items.filter(row=>matches(row,key)).length}
        </button>)}
      </div>
    </div>
    <p role="status">{visible.length ? 'Showing '+visible.length+' of '+items.length+' files' : 'No matching files. Try another filter or search.'}</p>
    {groups.map(group=>{
      const rows=visible.filter(row=>row.group===group);
      return rows.length ? <section className="grid gap-3" key={group}>
        <h2>{group} · {rows.length}</h2>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,300px),1fr))',gap:12}}>
          {rows.map(row=><article key={row.id} className="card grid gap-3 p-4 min-w-0" style={{alignContent:'space-between'}}>
            <div>
              <small>{row.changed?'Revised':'Original upload'} · v{row.revision}</small>
              <h3>{row.path}</h3>
              <p>{row.summary}</p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{row.label}</strong>
              <Link prefetch={false} className="btn btn-outline" aria-label={'Review '+row.path} href={'/seo-review?file='+row.id}>Review file</Link>
            </div>
          </article>)}
        </div>
      </section>:null;
    })}
  </div>;
}

export function Findings({pages}:{pages:[string,string][]}) {
  const [all,setAll]=useState(false);
  const issues=pages.filter(([,status])=>status!=='200 OK');
  const practice=issues.filter(([url])=>url.includes('/practice/test/')).length;
  return <details>
    <summary>{pages.length} page checks · {issues.length} need review</summary>
    {practice>0&&<p>{practice} affected practice tests. Check the shared template and confirm whether each test should point to an exam or have its own canonical URL.</p>}
    <label><input type="checkbox" checked={all} onChange={e=>setAll(e.target.checked)}/> Include passing pages</label>
    <ul style={{maxHeight:320,overflow:'auto'}}>{(all?pages:issues).map(([url,status])=><li key={url}><strong>{status}</strong> · {url}</li>)}</ul>
  </details>;
}
