import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

const file=process.argv[2];
const info=await stat(file);
if (!info.isFile() || info.size>2_000_000) throw Error('Invalid report file');
const raw=await readFile(file);
const url=z.string().startsWith('https://www.examtice.com/');
const report=z.object({
  schema:z.literal(1),complete:z.literal(true),target:z.literal('https://www.examtice.com'),
  groups:z.array(z.string()).min(1),exit_code:z.union([z.literal(0),z.literal(1)]),
  checked:z.array(url).min(1),blocked:z.array(url).default([]),exceeded:z.array(z.string()),
  findings:z.array(z.object({code:z.string(),severity:z.enum(['critical','high','medium','low']),
    recommendation:z.string().optional(),explanation:z.string().optional(),urls:z.array(url)}))
}).parse(JSON.parse(raw));
const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false}});
const {data:team,error}=await db.from('workspaces').select('id,organizations!inner(name)')
  .eq('key','workspace-7').eq('organizations.name','Examtice').single();
if(error||!team) throw Error('Unique Examtice workspace required');
const row={workspace_id:team.id,report,captured_at:info.mtime.toISOString(),digest:createHash('sha256').update(raw).digest('hex')};
const saved=await db.from('seo_audit_reports').insert(row);
if(saved.error && saved.error.code!=='23505') throw Error('Report insert failed '+saved.error.code);
const verify=await db.from('seo_audit_reports').select('id,report').eq('workspace_id',team.id)
  .eq('digest',row.digest).eq('captured_at',row.captured_at).single();
if(verify.error||verify.data.report.checked.length!==report.checked.length) throw Error('Report readback failed');
console.log('Verified report',verify.data.id,'pages',report.checked.length,'gate',report.exit_code);
