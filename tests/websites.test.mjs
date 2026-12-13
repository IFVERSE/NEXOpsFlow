import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDatabase,ids,asUser} from './database-fixture.mjs';

test('confirmed onboarding is atomic and DNS proof is isolated, rate limited and single use',async()=>{
  const db=await openDatabase();
  try {
    await db.exec('alter table auth.users add email_confirmed_at timestamptz');
    const actor=randomUUID(),request=randomUUID();
    await db.query('insert into auth.users(id) values($1)',[actor]);
    const run=(user,sql,params=[])=>asUser(db,user,tx=>tx.query(sql,params));
    const create=(org=null,key=request)=>run(actor,"select create_owned_workspace($1,'Team','Website team','workspace-7',$2) id",[key,org]);
    await assert.rejects(create());
    await db.exec('update auth.users set email_confirmed_at=now()');
    await assert.rejects(create(ids.organization));
    const space=(await create()).rows[0].id;
    assert.equal((await create()).rows[0].id,space);
    const memberships=(await run(actor,'select * from workspace_members')).rows;
    assert.equal(memberships.length,1);
    assert.equal(memberships[0].role_key,'admin');
    assert.equal((await run(actor,'select * from user_roles')).rows.length,0);
    const org=memberships[0].organization_id;
    await assert.rejects(create(org,randomUUID()));
    await run(actor,"select create_owned_workspace($1,null,'Writing','workspace-1',$2)",[randomUUID(),org]);
    const add=(uid,ws,domain)=>run(uid,'insert into website_assets(workspace_id,domain) values($1,$2) returning *',[ws,domain]);
    for(const domain of ['127.0.0.1','localhost','app.internal','https://example.com','evil.com/path','a..com']){
      await assert.rejects(add(actor,space,domain));
    }
    await assert.rejects(add(ids.member,ids.workspace,'example.com'));
    await assert.rejects(add(ids.admin,space,'example.com'));
    const site=(await add(actor,space,'www.example.com')).rows[0];
    await assert.rejects(add(actor,space,'www.example.com'));
    const other=(await add(ids.admin,ids.workspace,'www.example.com')).rows[0];
    assert.notEqual(site.challenge,other.challenge);
    assert.equal((await run(ids.admin,'select id from website_assets')).rows.length,1);
    assert.equal((await run(ids.outsider,'select id from website_assets')).rows.length,0);
    await assert.rejects(run(null,'select * from website_assets'));
    await assert.rejects(run(actor,'update website_assets set verified_at=now()'));
    const query='select * from verify_website_step($1,$2,$3,$4)';
    await assert.rejects(run(actor,query,[actor,space,site.id,null]));
    const step=(nonce=null,uid=actor,id=site.id)=>db.transaction(async tx=>{
      await tx.exec('set local role service_role');
      return (await tx.query(query,[uid,space,id,nonce])).rows;
    });
    await assert.rejects(step(null,ids.admin));
    assert.equal((await step(null,actor,other.id)).length,0);
    assert.equal((await step(site.challenge)).length,0);
    assert.equal((await step())[0].nonce,site.challenge);
    assert.equal((await step()).length,0);
    assert.equal((await step(other.challenge)).length,0);
    assert.equal((await step(site.challenge)).length,1);
    assert.equal((await step(site.challenge)).length,0);
    assert.equal((await run(actor,'select id from website_assets where verified_until>now()')).rows.length,1);
    assert.equal((await run(ids.admin,'select id from website_assets where verified_until>now()')).rows.length,0);
  }finally{await db.close();}
});
