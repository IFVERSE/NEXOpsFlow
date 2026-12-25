'use server';
import { redirect } from 'next/navigation';
import { access,problem } from './data';

export async function review(form:FormData) {
  const session = await access();
  if (session.state !== 'ready') redirect('/sign-in');
  const id = String(form.get('id'));
  const {data:f} = await session.supabase.from('seo_candidates').select('*').eq('id',id).eq('workspace_id',session.team.id).single();
  if (!f) redirect('/seo-review');
  const decision = String(form.get('decision'));
  const replacement = String(form.get('content')).replace(/\r\n/g,'\n');
  const reason = String(form.get('reason')??'').trim();
  const url = '/seo-review?file='+encodeURIComponent(id);
  if (decision!=='edit' && replacement!==f.content.replace(/\r\n/g,'\n')) redirect(url+'&result=unsaved');
  if ((decision==='approved'||decision==='edit') && problem(f.path,replacement)) redirect(url+'&result=invalid');
  const {error} = await session.supabase.rpc('review_candidate',{file_id:id,expected:Number(form.get('revision')),decision,reason,replacement});
  redirect(url+'&result='+(error?'failed':'saved'));
}
