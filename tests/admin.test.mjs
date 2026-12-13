import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, ids, asUser } from './database-fixture.mjs';

test('only scoped super admins manage confirmed members and changes are audited', async () => {
  const db = await openDatabase();
  try {
    await db.exec('alter table auth.users add email text, add email_confirmed_at timestamptz, add last_sign_in_at timestamptz');
    await db.exec("update auth.users set email=id::text || '@example.test', email_confirmed_at=now()");
    const directory = (user, tenant = ids.organization) => asUser(db, user, tx =>
      tx.query('select admin_directory($1) as result', [tenant]));
    const change = (actor, subject, before, after) => asUser(db, actor, tx =>
      tx.query('select admin_set_member($1,$2,$3,$4)', [ids.organization, subject + '@example.test', before, after]));
    await assert.rejects(directory(ids.admin), /Access denied/);
    await db.query("insert into user_roles values ($1,'super_admin')", [ids.admin]);
    await assert.rejects(directory(ids.admin, ids.otherOrganization), /Access denied/);
    await assert.rejects(change(ids.member, ids.member, 'member', 'admin'), /Access denied/);
    await assert.rejects(change(ids.admin, ids.admin, 'admin', null), /Protected/);
    await change(ids.admin, ids.outsider, null, 'member');
    await change(ids.admin, ids.outsider, 'member', 'operator');
    await assert.rejects(change(ids.admin, ids.outsider, 'member', null), /Refresh/);
    await change(ids.admin, ids.outsider, 'operator', null);
    const { rows: [{ result }] } = await directory(ids.admin);
    assert.equal(result.changes.length, 3);
    assert.ok(!result.members.some(member => member.id === ids.outsider));
  } finally {
    await db.close();
  }
});
