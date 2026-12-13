import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, ids, asUser } from './database-fixture.mjs';

test('SEO claims are exclusive and approval is restricted', async () => {
  const db = await openDatabase();
  try {
    await assert.rejects(asUser(db, ids.member, tx => tx.query(
      "insert into jobs(organization_id,task_type) values ($1,'robots.txt')", [ids.organization])));
    await db.query("insert into website_assets(workspace_id,domain,created_by,verified_at,verified_until) values ($1,'www.examtice.com',$2,now(),now()+interval '1 day')",[ids.workspace,ids.admin]);
    const { rows: [job] } = await asUser(db, ids.member, tx => tx.query(
      "insert into jobs(organization_id,task_type) values ($1,'robots.txt') returning id", [ids.organization]));
    const claim = () => db.query('select * from claim_seo($1,true)', [ids.organization]);
    assert.equal((await claim()).rows[0].status, 'processing');
    assert.equal((await claim()).rows.length, 0);
    await db.exec("update jobs set status='awaiting_approval'; insert into technical_files(job_id,draft,explanation) select id,'draft','{}' from jobs");
    const approve = user => asUser(db, user, tx => tx.query('select approve_seo($1)', [job.id]));
    await assert.rejects(approve(ids.member), /Approval denied/);
    await db.query("insert into user_roles values ($1,'super_admin')", [ids.admin]);
    await approve(ids.admin);
    assert.equal((await claim()).rows[0].status, 'pushing');
  } finally {
    await db.close();
  }
});
