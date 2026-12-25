import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, ids, asUser } from './database-fixture.mjs';

test('worker claims are tenant scoped, recoverable and fenced', async () => {
  const db = await openDatabase();
  try {
    await asUser(db, ids.member, tx => tx.query(
      "select enqueue_request_brief($1,gen_random_uuid(),'Test','Scope','normal')", [ids.organization]));
    const claim = (tx, org = ids.organization) => tx.query('select * from nexops.claim_brief($1)', [org]);
    await assert.rejects(asUser(db, ids.member, tx => claim(tx)), /permission denied/);
    const worker = action => db.transaction(async tx => {
      await tx.exec('set local role nexops_worker');
      return action(tx);
    });
    assert.equal((await worker(tx => claim(tx, ids.otherOrganization))).rows.length, 0);
    const first = (await worker(claim)).rows[0];
    assert.equal((await worker(claim)).rows.length, 0);
    await db.exec("update workflow_runs set leased_until=now()-interval '1 second'");
    const second = (await worker(claim)).rows[0];
    const finish = async job => (await worker(tx => tx.query(
      "select nexops.finish_brief($1,$2,'Result',$3) ok",
      [job.run_id, job.claim, JSON.stringify([{toolId:'format-brief@1',status:'succeeded'}])]))).rows[0].ok;
    assert.equal(await finish(first), false);
    assert.equal(await finish(second), true);
    assert.equal(await finish(second), false);
    assert.equal((await db.query('select * from execution_deliverables')).rows.length, 1);
  } finally { await db.close(); }
});
