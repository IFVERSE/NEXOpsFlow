import { createHmac, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { asUser, ids, openDatabase } from './database-fixture.mjs';

const db = await openDatabase();
await db.exec('alter table auth.users add email text, add last_sign_in_at timestamptz');
await db.query("insert into user_roles values ($1,'super_admin')", [ids.admin]);
const secret = randomBytes(32);
let examticeTestWorkspace;
if (process.env.NEXOPS_TEST_REVIEW === '1') {
  await db.query("update organizations set name='Examtice' where id=$1",[ids.organization]);
  const ws=(await db.query("insert into workspaces(organization_id,key) values($1,'workspace-7') returning id",[ids.organization])).rows[0].id;
  examticeTestWorkspace=ws;
  await db.query("insert into workspace_members values($1,$2,$3,'reviewer')",[ws,ids.organization,ids.reviewer]);
  await db.query("insert into seo_candidates(workspace_id,path,original,content) values ($1,'public/robots.txt','fixture','corrected fixture'),($1,'public/sitemap.xml','fixture','fixture')",[ws]);
  await db.query(`insert into seo_checks(candidate,revision,live_content,report) select id,1,'fixture',jsonb_build_object('ready',path='public/robots.txt','issues',jsonb_build_array(),'pages',jsonb_build_array()) from seo_candidates`);
}
const accounts = new Map(['member', 'reviewer', 'admin', 'outsider'].map((name) => [
  `${name}@example.test`,
  { id: ids[name], email: `${name}@example.test`, role: 'authenticated', aud: 'authenticated',
    created_at: new Date().toISOString(), user_metadata: {}, app_metadata: {} },
]));
const sessions = new Map();
const starter='20000000-0000-4000-8000-000000000009';
await db.query('insert into auth.users(id,email_confirmed_at) values($1,now())',[starter]);
accounts.set('starter@example.test',{...accounts.get('member@example.test'),id:starter,email:'starter@example.test'});
const json = (response, value, status = 200) => {
  response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
};
const eq = (url, field) => url.searchParams.get(field)?.replace(/^eq\./, '') ?? null;

async function body(request) {
  let content = '';
  for await (const chunk of request) content += chunk;
  return JSON.parse(content || '{}');
}

function tokenFor(user) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const payload = encode({ sub: user.id, aud: 'authenticated', role: 'authenticated',
    exp: 3600 + Math.floor(Date.now() / 1000) });
  const token = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + payload;
  return token + '.' + createHmac('sha256', secret).update(token).digest('base64url');
}

let nextWorkspaceRead;
let nextWorkspaceWrite;
let nextPkceExchange;
let publicScanRequestId;
let publicScanAttempts = 0;
const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  const user = sessions.get(request.headers.authorization?.replace(/^Bearer /, ''));
  try {
    if (url.pathname === '/__fixture/health') return json(response, { ready: true });
    if (url.pathname === '/__fixture/workspace-read' && request.method === 'POST') {
      const mode = (await body(request)).mode;
      nextWorkspaceRead = mode === 'success' ? undefined : mode;
      return json(response, null);
    }
    if (url.pathname === '/__fixture/workspace-write' && request.method === 'POST') {
      nextWorkspaceWrite = (await body(request)).mode;
      return json(response, null);
    }
    if (url.pathname === '/__fixture/pkce-exchange' && request.method === 'POST') {
      nextPkceExchange = 'success';
      return json(response, null);
    }
    if (url.pathname === '/__fixture/pkce-status') {
      return json(response, { ready: nextPkceExchange === 'success' });
    }
    if (url.pathname === '/auth/v1/signup') {
      const { email, options } = await body(request);
      return json(response, { id: ids.member, email, identities: [], confirmation_sent_at: new Date().toISOString(),
        confirmation_url: options?.emailRedirectTo });
    }
    if (url.pathname === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'pkce') {
        await body(request);
        if (!nextPkceExchange) return json(response, { code: 'bad_code_verifier', message: 'Invalid confirmation exchange' }, 400);
        nextPkceExchange = undefined;
        const account = accounts.get('starter@example.test');
        const token = tokenFor(account);
        sessions.set(token, account);
        return json(response, { access_token: token, refresh_token: 'test-refresh-token', expires_in: 3600,
          token_type: 'bearer', user: account });
      }
      const credentials = await body(request);
      const account = accounts.get(credentials.email);
      if (!account || credentials.password !== 'workspace-fixture') {
        return json(response, { code: 'invalid_credentials', message: 'Invalid credentials' }, 400);
      }
      const token = tokenFor(account);
      sessions.set(token, account);
      return json(response, { access_token: token, refresh_token: 'test-refresh-token', expires_in: 3600,
        token_type: 'bearer', user: account });
    }
    if (url.pathname === '/auth/v1/user') {
      return user ? json(response, user) : json(response, { message: 'Unauthorized' }, 401);
    }
    if (url.pathname === '/auth/v1/logout') return response.writeHead(204).end();
    if (url.pathname === '/api/public/v1/scans/challenge') {
      return json(response, { mode: 'proof-of-work', challenge: 'local-browser-fixture', difficulty_bits: 0, expires_in_seconds: 300 });
    }
    if (url.pathname === '/api/public/v1/scans' && request.method === 'POST') {
      const input = await body(request);
      publicScanAttempts += 1;
      if (publicScanAttempts === 1) {
        publicScanRequestId = input.request_id;
        return json(response, { code: 'engine_waking', error: 'Waking' }, 503);
      }
      if (input.request_id !== publicScanRequestId) return json(response, { error: 'Retry changed the request ID.' }, 409);
      return json(response, { token: 'a'.repeat(48), status: 'queued' }, 202);
    }
    if (url.pathname === `/api/public/v1/scans/${'a'.repeat(48)}`) {
      return json(response, { status: 'succeeded', steps: [], result: { origin: 'https://example.com', pages_scanned: 1,
        robots_txt_available: true, sitemap_found: false, response_time_ms: 80, response_time_p75_ms: 80,
        core_web_vitals: 'unavailable', findings: [], pages: [] }, files: [] });
    }
    if (!user) return json(response, { code: '42501', message: 'Authentication required' }, 401);

    if (url.pathname === '/rest/v1/examtice_seo_briefs' && process.env.NEXOPS_TEST_REVIEW === '1') {
      if (user.id !== ids.reviewer || eq(url, 'workspace_id') !== examticeTestWorkspace) return json(response, []);
      const report = {
        schema_version: 1,
        report_id: 'examtice-seo-update-2026-12-25',
        as_of: '2026-12-25',
        title: 'Examtice SEO review and implementation brief',
        status: 'Draft — evidence review only; no Examtice website change is approved or applied.',
        property: 'https://www.examtice.com/',
        evidence_period: 'Supplied export set is dated 2026-12-25.',
        period_notice: 'The request asks for 2025-12-19 through 2025-12-25, but the supplied files are from 2026-12-25. This brief uses only the supplied 2026 evidence and is not a 2025 report.',
        performance: { query_export: { rows: 1000, clicks: 24, impressions: 2733, ctr_percent: 0.878, impression_weighted_position: 29.496 }, trend: { note: 'Chart.csv is a Page Indexing affected-page chart; its latest rows end on 2026-12-21.' } },
        issues: [], approval_workflow: [], team_workflow: {}, method: [], unavailable: [], empty_exports: [],
      };
      const pdf = Buffer.from('%PDF-1.4\n% synthetic local browser fixture\n' + ' '.repeat(1400) + '\n%%EOF', 'utf8');
      return json(response, [{ report_id: report.report_id, as_of: report.as_of, requested_period: '2025-12-19 through 2025-12-25', report,
        report_pdf: `\\x${pdf.toString('hex')}`, report_sha256: '0'.repeat(64) }]);
    }

    if (url.pathname === '/rest/v1/workspace_members' && nextWorkspaceRead) {
      const mode = nextWorkspaceRead;
      if (mode === 'delay') {
        nextWorkspaceRead = undefined;
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
      if (mode === 'error') return json(response, { code: 'fixture_error', message: 'Test read failure' }, 500);
    }

    const input = request.method === 'POST' ? await body(request) : null;
    if(url.pathname==='/websites/verify') return json(response,{verified:false},422);
    if(url.pathname==='/workspace') return json(response,{runs:[]});
    if (url.pathname.startsWith('/rest/v1/rpc/') && nextWorkspaceWrite) {
      const mode = nextWorkspaceWrite;
      nextWorkspaceWrite = undefined;
      await new Promise((resolve) => setTimeout(resolve, 850));
      if (mode === 'error') return json(response, { code: 'fixture_error', message: 'Test write failure' }, 500);
    }
    const output = await asUser(db, user.id, async (tx) => {
      const workspace = eq(url, 'workspace_id');
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 25);
      switch (url.pathname) {
        case '/rest/v1/rpc/create_owned_workspace':
          return (await tx.query('select create_owned_workspace($1,$2,$3,$4,$5) id',
            [input.submission,input.organization_name,input.workspace_name,input.template,input.tenant])).rows[0].id;
        case '/rest/v1/rpc/ensure_personal_workspace':
          return (await tx.query('select ensure_personal_workspace() id')).rows[0].id;
        case '/rest/v1/website_assets':
          if(input){
            await tx.query('insert into website_assets(workspace_id,domain) values($1,$2)',[input.workspace_id,input.domain]);
            return [];
          }
          return (await tx.query('select * from website_assets where workspace_id=$1 and ($2::boolean=false or verified_until>now())',
            [workspace,url.searchParams.has('verified_until')])).rows;
        case '/rest/v1/seo_audit_reports':
          return [{captured_at:new Date().toISOString(),digest:'fixture',report:{target:'Fixture',groups:['metadata'],checked:['/'],exit_code:1,findings:[{code:'h1',severity:'medium',urls:['/']}]}}];
        case '/rest/v1/seo_candidates': {
          if(url.searchParams.get('select')==='workspace_id') return (await tx.query('select workspace_id from seo_candidates limit 1')).rows;
          const rows=(await tx.query('select * from seo_candidates where workspace_id=$1',[workspace])).rows;
          return eq(url,'id') ? rows.find(row=>row.id===eq(url,'id') &&
            (!eq(url,'state')||row.state===eq(url,'state')) &&
            (!eq(url,'revision')||row.revision===Number(eq(url,'revision'))))??null : rows;
        }
        case '/rest/v1/seo_checks': {
          const rows=(await tx.query('select * from seo_checks where candidate=$1 and ($2::int is null or revision=$2)',[eq(url,'candidate'),eq(url,'revision')])).rows;
          return request.headers.accept?.includes('vnd.pgrst.object') ? rows[0]??null : rows;
        }
        case '/rest/v1/seo_reviews':
          return (await tx.query('select * from seo_reviews where candidate=$1',[eq(url,'candidate')])).rows;
        case '/rest/v1/rpc/review_candidate':
          await tx.query('select review_candidate($1,$2,$3,$4,$5)',[input.file_id,input.expected,input.decision,input.reason,input.replacement]);
          return true;
        case '/rest/v1/user_roles':
          return (await tx.query('select role from user_roles where user_id=$1', [user.id])).rows;
        case '/rest/v1/rpc/admin_directory':
          return (await tx.query('select admin_directory($1) as directory', [input.tenant])).rows[0].directory;
        case '/rest/v1/organization_memberships':
          {
          const rows = (await tx.query(`select organization_id,role from public.organization_memberships
            where user_id=$1 and ($2::text is null or role=$2) and ($3::uuid is null or organization_id=$3) limit $4`,
          [user?.id ?? null,eq(url,'role'),eq(url,'organization_id'),limit])).rows;
          return request.headers.accept?.includes('vnd.pgrst.object') ? rows[0] ?? null : rows;
          }
        case '/rest/v1/studio_tasks': {
          const rows = (await tx.query(`select t.id,t.created_by,t.title,t.description,t.workspace_key,t.status,
            t.due_date,t.draft,t.version,t.submitted_at,t.completed_at,
            coalesce((select json_agg(json_build_object('id',h.id,'label',h.label,'note',h.note,
              'content',h.content,'occurred_at',h.occurred_at) order by h.id desc)
              from public.studio_history h where h.task_id=t.id),'[]'::json) as studio_history
            from public.studio_tasks t where t.organization_id=$1 and ($2::uuid is null or t.id=$2)
            order by t.created_at desc limit $3`, [eq(url,'organization_id'),eq(url,'id'),limit])).rows;
          return request.headers.accept?.includes('vnd.pgrst.object') ? rows[0] ?? null : rows;
        }
        case '/rest/v1/rpc/studio_create_task':
          return (await tx.query(`select public.studio_create_task($1,$2,$3,$4,$5) as value`,
            [input.p_organization_id,input.p_workspace_key,input.p_title,input.p_description,input.p_due_date])).rows[0].value;
        case '/rest/v1/workspace_members': {
          const rows = (await tx.query(`select m.organization_id, jsonb_build_object('id',w.id,'key',w.key,'display_name',w.display_name,'organization',jsonb_build_object('name',o.name)) workspace,
              jsonb_build_object('key',r.key) role
            from public.workspace_members m join public.workspaces w on w.id=m.workspace_id
            join public.organizations o on o.id=w.organization_id
            join public.roles r on r.key=m.role_key
            where m.user_id=$1 and ($2::uuid is null or m.organization_id=$2)`,
          [user?.id ?? null,eq(url,'organization_id')])).rows;
          return rows;
        }
        case '/rest/v1/tasks': {
          const rawStatus = url.searchParams.get('status');
          const statuses = rawStatus?.startsWith('in.') ? ['open','in_progress'] :
            rawStatus?.startsWith('eq.') ? [eq(url,'status')] : null;
          return (await tx.query(`select id,title,description,status,status_revision,status_before_completion,due_at from public.tasks
            where workspace_id=$1 and assigned_to=$2 and ($3::text[] is null or status=any($3))
            order by priority desc,due_at,id limit $4 offset $5`,
          [workspace,eq(url,'assigned_to'),statuses,limit,offset])).rows;
        }
        case '/rest/v1/deliverables':
          return (await tx.query(`select d.id,d.title,d.body,d.status,d.submitted_by,coalesce((
            select jsonb_agg(a) from (select decision,comment,decided_at from public.approvals
              where deliverable_id=d.id order by decided_at desc limit 1) a
            ), '[]'::jsonb) as approvals
            from public.deliverables d where d.workspace_id=$1 and ($2::public.deliverable_status is null or d.status=$2)
            order by d.created_at desc,d.id limit $3 offset $4`,[workspace,eq(url,'status'),limit,offset])).rows;
        case '/rest/v1/rpc/apply_workspace_action': {
          const result = await tx.query('select public.apply_workspace_action($1,$2,$3,$4,$5,$6) as id',
            [input.p_workspace_id, input.p_record_id, input.p_action, input.p_title ?? null,
              input.p_body ?? null, input.p_decision ?? null]);
          return result.rows[0].id;
        }
        case '/rest/v1/rpc/toggle_workspace_task':
          return (await tx.query('select public.toggle_workspace_task($1,$2,$3,$4) as result',
            [input.p_workspace_id, input.p_record_id, input.p_expected_revision, input.p_mutation_id])).rows[0].result;
        case '/rest/v1/operational_requests':
          return [];
        default:
          return null;
      }
    });
    return json(response, output, output === null ? 404 : 200);
  } catch (error) {
    return json(response, { code: error.code ?? 'fixture_error', message: error.message }, error.code === '42501' ? 403 : 400);
  }
});

server.listen(18781, '127.0.0.1');
