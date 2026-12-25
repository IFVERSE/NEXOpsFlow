import { workspaceMemberships } from '@/lib/workspace-data';
import { parse } from '@babel/parser';

export const technical = ['public/robots.txt','public/sitemap.xml'];
export async function access() {
  const session = await workspaceMemberships();
  if (session.state !== 'ready') return session;
  const eligible = session.memberships.filter(m => m.config.key === 'workspace-7' && m.role !== 'member' &&
    (!process.env.SEO_REVIEW_WORKSPACE_ID || m.id===process.env.SEO_REVIEW_WORKSPACE_ID));
  if(!eligible.length) return {state:'denied'} as const;
  const {data,error}=await session.supabase.from('seo_candidates').select('workspace_id')
    .in('workspace_id',eligible.map(m=>m.id));
  if(error) return {state:'unavailable'} as const;
  if(new Set(data?.map(row=>row.workspace_id)).size>1) return {state:'ambiguous'} as const;
  const team = eligible.find(m=>m.id===data?.[0]?.workspace_id);
  return team ? {...session, team} : {state:'denied'} as const;
}
export function problem(path:string, source:string) {
  if (!source.trim() || Buffer.byteLength(source)>150000) return 'File empty or too large.';
  if (/PRIVATE KEY|gsk_|ghp_|sb_secret_|xai-/i.test(source)) return 'Remove possible credentials.';
  if (/\.jsx?$/.test(path)) {
    try { parse(source,{sourceType:'unambiguous',plugins:['jsx']}); }
    catch (error) { return (error as Error).message; }
    if (path==='lib/exam-data.js' && /TODO/.test(source)) return 'Replace the sample data adapter with real exam data.';
  }
  return '';
}
