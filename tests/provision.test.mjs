import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase, ids, asUser} from './database-fixture.mjs';

test('only scoped super admins can provision workspaces and stale edits fail', async () => {
  const db = await openDatabase();
  try {
    await db.query("insert into user_roles values ($1,'super_admin')",[ids.admin]);
    const assign = (actor,subject,before,after) => asUser(db,actor,tx =>
      tx.query("select assign_workspace($1,$2,'workspace-2',$3,$4)",[ids.organization,subject,before,after]));
    await assert.rejects(assign(ids.member,ids.reviewer,null,'admin'));
    await assert.rejects(assign(ids.admin,ids.outsider,null,'member'));
    await assert.rejects(assign(ids.admin,ids.admin,null,'member'));
    await assign(ids.admin,ids.member,null,'reviewer');
    await assert.rejects(assign(ids.admin,ids.member,null,'admin'));
    const roster = await asUser(db,ids.admin,tx=>tx.query('select * from admin_workspace_access($1)',[ids.organization]));
    assert.ok(roster.rows.some(row=>row.workspace_key==='workspace-2' && row.assigned_role==='reviewer'));
    await assign(ids.admin,ids.member,'reviewer',null);
  } finally { await db.close(); }
});
