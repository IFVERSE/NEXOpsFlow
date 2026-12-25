import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, ids, asUser } from './database-fixture.mjs';

test('studio isolates organizations and enforces authorship, revision and independent review', async () => {
  const db = await openDatabase();
  try {
    const run = (user, query, params) => asUser(db, user, tx => tx.query(query, params));
    const created = await run(ids.admin, "select studio_create_task($1,'research','Audit','',null) id", [ids.organization]);
    const task = [created.rows[0].id];
    assert.equal((await run(ids.outsider, 'select * from studio_tasks')).rows.length, 0);
    await assert.rejects(run(ids.member, "select studio_save_task_draft($1,'foreign')", task));
    await run(ids.admin, "select studio_save_task_draft($1,'draft')", task);
    const submit = () => run(ids.admin, "select studio_submit_task($1,'output')", task);
    const approve = user => run(user, "select studio_review_task($1,'approve','')", task);
    await submit();
    for (const actor of [ids.member, ids.admin, ids.outsider]) await assert.rejects(approve(actor));
    await run(ids.reviewer, "select studio_review_task($1,'revise','Add sources')", task);
    await submit();
    await approve(ids.reviewer);
    await assert.rejects(submit());
    const result = await run(ids.admin, 'select status,version from studio_tasks');
    assert.deepEqual(result.rows, [{ status: 'Approved', version: 2 }]);
    assert.equal((await run(ids.outsider, 'select * from studio_history')).rows.length, 0);
  } finally {
    await db.close();
  }
});
