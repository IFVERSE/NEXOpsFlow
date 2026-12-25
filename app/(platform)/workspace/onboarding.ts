'use server';

import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { workspaceMemberships } from '@/lib/workspace-data';
import {workerUrl} from '@/lib/worker-url';

const label=z.string().trim().min(1).max(80);
const setup=z.object({
  submission:z.uuid(), organization_name:z.string().trim().max(80),
  workspace_name:label, template:z.string().regex(/^workspace-[1-7]$/),
  tenant:z.union([z.uuid(),z.literal('')])
});

async function selectOrg(id:string){
  (await cookies()).set('nexops-org',id,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/'});
}

export async function switchOrganization(form:FormData){
  const session=await workspaceMemberships();
  const tenant=String(form.get('tenant'));
  if(session.state!=='ready'||!session.memberships.some(m=>m.organizationId===tenant)) redirect('/workspace');
  await selectOrg(tenant);
  redirect('/#overview');
}

export async function createWorkspace(form:FormData){
  const session=await workspaceMemberships();
  if(session.state!=='ready') redirect('/sign-in');
  const parsed=setup.safeParse(Object.fromEntries(form));
  if(!parsed.success||(!parsed.data.tenant&&!parsed.data.organization_name)) redirect('/workspace?setup=invalid');
  const input=parsed.data;
  const {data,error}=await session.supabase.rpc('create_owned_workspace',{...input,tenant:input.tenant||null});
  if(error||!z.uuid().safeParse(data).success) redirect('/workspace?setup='+(error?.code==='23505'?'duplicate':'failed'));
  redirect('/workspace/websites?workspace='+data+'&status=created');
}

const domain=z.string().trim().toLowerCase()
  .transform(value=>value.replace(/^https?:\/\//,'').replace(/\/$/,'').replace(/\.$/,''))
  .pipe(z.string().max(240).regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/)
    .refine(value=>!/(?:\.(?:local|localhost|internal|test|invalid|example|onion|arpa))$/.test(value)));

async function admin(form:FormData){
  const session=await workspaceMemberships();
  if(session.state!=='ready') redirect('/sign-in');
  const workspace=String(form.get('workspace'));
  if(!session.memberships.some(m=>m.id===workspace&&m.role==='admin')) redirect('/workspace');
  return {session,workspace,path:'/workspace/websites?workspace='+workspace+'&status='};
}

export async function registerWebsite(form:FormData){
  const {session,workspace,path}=await admin(form);
  const host=domain.safeParse(form.get('domain'));
  if(!host.success) redirect(path+'invalid');
  const {error}=await session.supabase.from('website_assets').insert({workspace_id:workspace,domain:host.data});
  redirect(path+(!error?'registered':error.code==='23505'?'duplicate':'failed'));
}

export async function verifyWebsite(form:FormData){
  const {session,workspace,path}=await admin(form);
  const asset=z.uuid().safeParse(form.get('asset'));
  if(!asset.success) redirect(path+'failed');
  const {data}=await session.supabase.auth.getSession();
  if(!data.session) redirect('/sign-in');
  let status='unavailable';
  try {
    const response=await fetch(workerUrl('/websites/verify'),{
      method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000),
      headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},
      body:JSON.stringify({workspace,asset:asset.data})
    });
    if(response.ok&&(await response.json()).verified===true) status='verified';
    else if(response.status===429) status='wait';
    else if(response.status===422) status='pending';
    else if(response.status===403) status='failed';
  } catch { /* No upstream credentials or provider errors in the client. */ }
  redirect(path+status);
}
