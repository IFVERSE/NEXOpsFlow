import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase,ids,asUser} from './database-fixture.mjs';

test('engineering review is scoped and a correction invalidates an approval', async()=>{
  const db=await openDatabase();
  try {
    const ws=(await db.query("insert into workspaces(organization_id,key) values($1,'workspace-7') returning id",[ids.organization])).rows[0].id;
    await db.query("insert into workspace_members values($1,$2,$3,'reviewer'),($1,$2,$4,'admin')",[ws,ids.organization,ids.reviewer,ids.admin]);
    const file=(await db.query("insert into seo_candidates(workspace_id,path,original,content) values($1,'pages/exams/[slug].js','text','text') returning id",[ws])).rows[0].id;
    const change=(uid,rev,action,value=null)=>asUser(db,uid,tx=>tx.query("select review_candidate($1,$2,$3,'review note',$4)",[file,rev,action,value]));
    await assert.rejects(change(ids.member,1,'approved'));
    await change(ids.admin,1,'approved');
    await change(ids.admin,2,'edit','fixed');
    await assert.rejects(change(ids.reviewer,2,'approved'));
    await assert.rejects(change(ids.admin,3,'approved'));
    await change(ids.reviewer,3,'approved');
    const robots=(await db.query("insert into seo_candidates(workspace_id,path,original,content) values($1,'public/robots.txt','test','test') returning id",[ws])).rows[0].id;
    const approve=()=>asUser(db,ids.reviewer,tx=>tx.query("select review_candidate($1,1,'approved','checked',null)",[robots]));
    await assert.rejects(approve(),/Fresh passing/);
    await db.query(`insert into seo_checks(candidate,revision,live_content,report) values ($1,1,'test','{"ready":true}')`,[robots]);
    await approve();
    await db.query(`insert into seo_audit_reports(workspace_id,captured_at,digest,report) values
      ($1,now(),repeat('a',64),'{"schema":1,"complete":true,"target":"https://www.examtice.com","exit_code":1,"checked":["/"],"groups":["metadata"],"findings":[]}')`,[ws]);
    const reports=uid=>asUser(db,uid,tx=>tx.query('select * from seo_audit_reports'));
    assert.equal((await reports(ids.reviewer)).rows.length,1);
    assert.equal((await reports(ids.member)).rows.length,0);
    assert.equal((await reports(ids.outsider)).rows.length,0);
    await assert.rejects(asUser(db,ids.reviewer,tx=>tx.query('delete from seo_audit_reports')));
    assert.equal((await asUser(db,ids.outsider,tx=>tx.query('select * from seo_reviews'))).rows.length,0);
  } finally {await db.close();}
});
