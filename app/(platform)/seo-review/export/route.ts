import {createHash} from 'node:crypto';
import {zipSync,strToU8} from 'fflate';
import {access,technical,problem} from '../data';

export async function GET(request:Request){
  const session=await access();
  if(session.state!=='ready') return new Response(null,{status:403});
  const q=new URL(request.url).searchParams;
  const {data:f}=await session.supabase.from('seo_candidates').select('*')
    .eq('workspace_id',session.team.id).eq('state','approved').eq('id',q.get('id'))
    .eq('revision',Number(q.get('revision'))).single();
  if(!f||!f.reviewer||problem(f.path,f.content)||!'README.md next.config.js lib/site.js lib/slug-map.js lib/schema.js lib/exam-data.js lib/sitemap-generate.js components/SeoHead.jsx components/OptimizedImage.jsx pages/_app.js pages/_document.js pages/exams/[slug].js pages/practice/test/[slug].js public/robots.txt public/sitemap.xml public/OG-DEFAULT-README.txt'.split(' ').includes(f.path))
    return new Response('Approval required',{status:409});
  if(technical.includes(f.path)){
    const {data:c}=await session.supabase.from('seo_checks').select('checked_at,report')
      .eq('candidate',f.id).eq('revision',f.revision-1).order('id',{ascending:false}).limit(1).single();
    if(!c?.report.ready||Date.now()-Date.parse(c.checked_at)>86400000)
      return new Response('Check expired. Request a fresh review.',{status:409});
  }
  const manifest={path:f.path,revision:f.revision,sha256:createHash('sha256').update(f.content).digest('hex')};
  const zip=zipSync({[f.path]:strToU8(f.content),'manifest.json':strToU8(JSON.stringify(manifest,null,2))});
  return new Response(new Uint8Array(zip),{headers:{'Content-Type':'application/zip','Cache-Control':'private, no-store',
    'Content-Disposition':'attachment; filename="examtice-v'+f.revision+'.zip"'}});
}
