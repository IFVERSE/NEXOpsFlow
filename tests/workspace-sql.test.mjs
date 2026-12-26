import test from 'node:test';
import assert from 'node:assert/strict';
import { asUser, ids, openDatabase } from './database-fixture.mjs';
import { DELIVERABLE_STATUSES } from '../lib/workspace-policy.ts';

test('only the assignee can toggle task status, with revision checks, exact reopen and idempotent retry', async () => {
  const db = await openDatabase();
  const { workspace, task, member, reviewer, outsider } = ids;
  const toggle = async (actor, revision, key) => (await asUser(db, actor, (tx) => tx.query(
    'select public.toggle_workspace_task($1,$2,$3,$4) as result', [workspace, task, revision, key],
  ))).rows[0].result;
  try {
    await db.query("update public.tasks set status = 'in_progress' where id = $1", [task]);
    const completion = crypto.randomUUID();
    for (const actor of [null, reviewer, outsider]) await assert.rejects(toggle(actor, 1, completion), { code: '42501' });
    assert.deepEqual(await toggle(member, 1, completion), { status: 'completed', revision: 2, previous: 'in_progress' });
    assert.deepEqual(await toggle(member, 1, completion), { status: 'completed', revision: 2, previous: 'in_progress' });
    assert.deepEqual(await toggle(member, 1, crypto.randomUUID()), { conflict: true });
    assert.deepEqual(await toggle(member, 2, crypto.randomUUID()), { status: 'in_progress', revision: 3, previous: null });
    assert.deepEqual(await toggle(member, 1, completion), { status: 'in_progress', revision: 3, previous: null });
    const events = await db.query('select event_type from public.activity_logs order by id');
    assert.deepEqual(events.rows.map((event) => event.event_type), ['task.completed', 'task.reopened']);
  } finally {
    await db.close();
  }
});

test('confirmed users receive one personal workspace and existing workspace admins keep theirs', async () => {
  const db = await openDatabase();
  try {
    const fresh = '20000000-0000-4000-8000-000000000009';
    await db.query(`insert into auth.users(id,email_confirmed_at,raw_user_meta_data)
      values($1,now(),'{"display_name":"New User"}'::jsonb)`, [fresh]);
    const provision = (actor) => asUser(db, actor, (tx) => tx.query('select public.ensure_personal_workspace() id'));
    const created = (await provision(fresh)).rows[0].id;
    assert.equal((await provision(fresh)).rows[0].id, created);
    const rows = await asUser(db, fresh, (tx) => tx.query(`select w.display_name,w.key,m.role_key,o.name organization
      from workspace_members m join workspaces w on w.id=m.workspace_id
      join organizations o on o.id=w.organization_id where m.user_id=$1`, [fresh]));
    assert.deepEqual(rows.rows, [{ display_name: 'My Workspace', key: 'workspace-7', role_key: 'admin', organization: 'My Workspace' }]);
    await db.query('update auth.users set email_confirmed_at=now() where id=$1', [ids.admin]);
    assert.equal((await provision(ids.admin)).rows[0].id, ids.workspace);
    await assert.rejects(asUser(db, ids.outsider, (tx) => tx.query('select ensure_personal_workspace()')));
  } finally {
    await db.close();
  }
});

test('search analysis persistence is owner scoped, Super Admin writable and duplicate exports are idempotent', async () => {
  const db = await openDatabase();
  await db.query("insert into public.user_roles values ($1,'super_admin')", [ids.admin]);
  const runId = '80000000-0000-4000-8000-000000000001';
  const exportId = '90000000-0000-4000-8000-000000000001';
  const digest = 'a'.repeat(64);
  const csv = 'Query,Clicks,Impressions,Position\\nfixture,1,20,5';
  try {
    await assert.rejects(asUser(db, ids.reviewer, (tx) => tx.query(`insert into public.analysis_runs
      (id,owner_id,target_url,status,analyzer_version) values($1,$2,'https://www.examtice.com','running','fixture')`, [runId, ids.reviewer])), { code: '42501' });
    await asUser(db, ids.admin, (tx) => tx.query(`insert into public.analysis_runs
      (id,owner_id,target_url,status,analyzer_version) values($1,$2,'https://www.examtice.com','running','fixture')`, [runId, ids.admin]));
    await asUser(db, ids.member, async (tx) => {
      assert.equal((await tx.query('select id from public.analysis_runs')).rows.length, 0);
      assert.equal((await tx.query('select id from public.analysis_exports')).rows.length, 0);
    });
    const insertExport = () => asUser(db, ids.admin, (tx) => tx.query(`insert into public.analysis_exports
      (id,run_id,format,encoding,filename,content,sha256,byte_size)
      values($1,$2,'text/csv','utf-8','query.csv',$3,$4,$5) on conflict(run_id,format,sha256) do nothing`,
    [exportId, runId, csv, digest, Buffer.byteLength(csv)]));
    await insertExport();
    await insertExport();
    assert.equal((await db.query('select count(*)::int count from public.analysis_exports')).rows[0].count, 1);
    const denied = await asUser(db, ids.outsider, (tx) => tx.query(`update public.analysis_runs set status='failed' where id=$1 returning id`, [runId]));
    assert.equal(denied.rows.length, 0, 'RLS must hide another owner’s run from updates');
    await asUser(db, ids.admin, (tx) => tx.query(`update public.analysis_runs set status='failed',error='fixture',finished_at=now() where id=$1`, [runId]));
    await assert.rejects(db.query(`insert into public.analysis_exports
      (run_id,format,encoding,filename,content,sha256,byte_size)
      values($1,'text/csv','utf-8','large.csv',$2,$3,524289)`, [runId, 'x'.repeat(524289), 'b'.repeat(64)]));
  } finally {
    await db.close();
  }
});

test('workspace migrations preserve intake, enforce grants and enforce transitions under RLS', async () => {
  const db = await openDatabase();
  const { organization, member, reviewer, admin, outsider, workspace, task, otherTask, deliverable } = ids;
  const exposed = ['profiles','roles','workspaces','workspace_members','tasks','deliverables','approvals','validation_results','activity_logs','integrations'];
  const select = (actor, table) => asUser(db, actor, (tx) => tx.query('select * from public.' + table));
  const action = (actor, operation, id, { title = null, body = null, decision = null } = {}) =>
    asUser(db, actor, (tx) => tx.query('select public.apply_workspace_action($1,$2,$3,$4,$5,$6)', [workspace,id,operation,title,body,decision]));

  try {
    assert.deepEqual((await db.query("select unnest(enum_range(null::public.deliverable_status)) as status")).rows.map((row) => row.status), DELIVERABLE_STATUSES);
    const { rows } = await db.query('select relname,relrowsecurity from pg_class where relname = any($1::text[])', [exposed]);
    assert.equal(rows.filter((row) => row.relrowsecurity).length, exposed.length);
    for (const table of exposed) {
      await assert.rejects(select(null, table), { code: '42501' });
      for (const actor of [member, reviewer, admin]) {
        for (const mutation of ['insert into public.' + table + ' default values', 'delete from public.' + table]) {
          await assert.rejects(asUser(db, actor, (tx) => tx.exec(mutation)), { code: '42501' });
        }
        const column = (await db.query(`select column_name from information_schema.columns
          where table_schema='public' and table_name=$1 and is_identity='NO' order by ordinal_position limit 1`, [table])).rows[0].column_name;
        await assert.rejects(asUser(db, actor, (tx) => tx.exec(`update public.${table} set ${column}=${column}`)), { code: '42501' });
        const visible = (await select(actor, table)).rows;
        if (['profiles','roles','workspace_members','workspaces','tasks'].includes(table)) assert.equal(visible.length,1,table);
      }
    }
    assert.equal((await select(member,'integrations')).rows.length,0);
    assert.equal((await select(reviewer,'integrations')).rows.length,0);
    assert.equal((await select(admin,'integrations')).rows.length,1);
    assert.equal((await select(outsider,'integrations')).rows.length,0);
    assert.deepEqual((await select(outsider,'tasks')).rows.map(({id})=>id),[otherTask]);
    await assert.rejects(action(null,'complete_task',task),{code:'42501'});
    await assert.rejects(action(outsider,'complete_task',task),{code:'42501'});
    await assert.rejects(action(reviewer,'complete_task',task),{code:'42501'});
    await action(member,'complete_task',task);
    await action(member,'complete_task',task);
    assert.equal((await select(member,'tasks')).rows[0].status,'completed');
    await action(member,'save_draft',deliverable,{title:'Inventory',body:'First draft'});
    await action(member,'submit',deliverable,{title:'Inventory',body:'Counted 24 items'});
    await assert.rejects(action(member,'begin_review',deliverable),{code:'42501'});
    await assert.rejects(action(outsider,'begin_review',deliverable),{code:'42501'});
    await assert.rejects(action(reviewer,'decide',deliverable,{decision:'approved'}),{code:'23514'});
    await action(reviewer,'begin_review',deliverable);
    await assert.rejects(action(reviewer,'decide',deliverable,{decision:'changes_requested'}),{code:'23514'});
    await action(reviewer,'decide',deliverable,{decision:'changes_requested',body:'Add the count of damaged items.'});
    assert.equal((await select(member,'approvals')).rows[0].decision,'changes_requested');
    await action(member,'submit',deliverable,{title:'Inventory',body:'24 items and 1 damaged item'});
    await action(admin,'begin_review',deliverable);
    await action(admin,'decide',deliverable,{decision:'approved'});
    await assert.rejects(action(reviewer,'decide',deliverable,{decision:'rejected',body:'conflict'}),{code:'23514'});
    assert.equal((await select(member,'deliverables')).rows[0].status,'approved');
    assert.equal((await select(outsider,'deliverables')).rows.length,0);
    assert.equal((await select(outsider,'approvals')).rows.length,0);
    assert.equal((await select(member,'activity_logs')).rows.length,0);
    assert.equal((await select(reviewer,'activity_logs')).rows.length,0);
    await db.query("insert into public.validation_results(deliverable_id,status,summary) values ($1,'passed','Fixture validation')",[deliverable]);
    assert.equal((await select(member,'validation_results')).rows.length,1);
    assert.equal((await select(outsider,'validation_results')).rows.length,0);
    assert.deepEqual((await select(admin,'activity_logs')).rows.map((row)=>row.event_type),[
      'task.completed','deliverable.draft_saved','deliverable.submitted','deliverable.in_review',
      'deliverable.changes_requested','deliverable.submitted','deliverable.in_review','deliverable.approved',
    ]);
    const submission = '70000000-0000-4000-8000-000000000001';
    const enqueue = (actor) => asUser(db,actor,(tx)=>tx.query(
      "select public.enqueue_request_brief($1,$2,'Brief','Summarize inventory','normal') as id",[organization,submission]));
    await assert.rejects(enqueue(null),{code:'42501'});
    await assert.rejects(enqueue(outsider),{code:'42501'});
    assert.deepEqual((await enqueue(member)).rows,(await enqueue(member)).rows);
    assert.equal((await select(member,'workflow_runs')).rows[0].status,'queued');
  } finally {
    await db.close();
  }
});
test('workspace file metadata and Storage objects are member-scoped with uploader/admin deletion', async () => {
  const db = await openDatabase();
  const { workspace, member, reviewer, admin, outsider } = ids;
  const fileA = '60000000-0000-4000-8000-000000000001';
  const fileB = '60000000-0000-4000-8000-000000000002';
  const pathA = `${workspace}/${member}/a.js`;
  const pathB = `${workspace}/${member}/b.js`;
  try {
    await db.query(`insert into public.workspace_files
      (id,workspace_id,owner_id,object_path,file_name,mime_type,size_bytes,sha256)
      values ($1,$2,$3,$4,'a.js','text/javascript',12,$5),
             ($6,$2,$3,$7,'b.js','text/javascript',12,$5)`,
      [fileA, workspace, member, pathA, 'a'.repeat(64), fileB, pathB]);
    await db.query(`insert into storage.objects(bucket_id,name,owner_id)
      values ('nexops-workspace-files',$1,$2),('nexops-workspace-files',$3,$2)`,
      [pathA, member, pathB]);

    const listFiles = (actor) => asUser(db, actor, (tx) => tx.query(
      'select id from public.workspace_files order by id'
    ));
    const listObjects = (actor) => asUser(db, actor, (tx) => tx.query(
      "select name from storage.objects where bucket_id='nexops-workspace-files' order by name"
    ));
    assert.equal((await listFiles(member)).rows.length, 2);
    assert.equal((await listFiles(reviewer)).rows.length, 2);
    assert.equal((await listFiles(admin)).rows.length, 2);
    assert.equal((await listFiles(outsider)).rows.length, 0);
    assert.equal((await listObjects(reviewer)).rows.length, 2);
    assert.equal((await listObjects(outsider)).rows.length, 0);

    const reviewerDelete = await asUser(db, reviewer, (tx) => tx.query(
      'delete from public.workspace_files where id=$1 returning id', [fileA]
    ));
    assert.equal(reviewerDelete.rows.length, 0);
    const memberDelete = await asUser(db, member, (tx) => tx.query(
      'delete from public.workspace_files where id=$1 returning id', [fileA]
    ));
    assert.equal(memberDelete.rows.length, 1);
    const adminDelete = await asUser(db, admin, (tx) => tx.query(
      'delete from public.workspace_files where id=$1 returning id', [fileB]
    ));
    assert.equal(adminDelete.rows.length, 1);

    const deniedObjectDelete = await asUser(db, reviewer, (tx) => tx.query(
      'delete from storage.objects where bucket_id=$1 and name=$2 returning id',
      ['nexops-workspace-files', pathA]
    ));
    assert.equal(deniedObjectDelete.rows.length, 0);
    const ownerObjectDelete = await asUser(db, member, (tx) => tx.query(
      'delete from storage.objects where bucket_id=$1 and name=$2 returning id',
      ['nexops-workspace-files', pathA]
    ));
    assert.equal(ownerObjectDelete.rows.length, 1);
    const adminObjectDelete = await asUser(db, admin, (tx) => tx.query(
      'delete from storage.objects where bucket_id=$1 and name=$2 returning id',
      ['nexops-workspace-files', pathB]
    ));
    assert.equal(adminObjectDelete.rows.length, 1);
  } finally {
    await db.close();
  }
});
