import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

export const ids = {
  organization: '10000000-0000-4000-8000-000000000001',
  otherOrganization: '10000000-0000-4000-8000-000000000002',
  member: '20000000-0000-4000-8000-000000000001',
  reviewer: '20000000-0000-4000-8000-000000000002',
  admin: '20000000-0000-4000-8000-000000000003',
  outsider: '20000000-0000-4000-8000-000000000004',
  workspace: '30000000-0000-4000-8000-000000000001',
  otherWorkspace: '30000000-0000-4000-8000-000000000002',
  task: '40000000-0000-4000-8000-000000000001',
  otherTask: '40000000-0000-4000-8000-000000000002',
  deliverable: '50000000-0000-4000-8000-000000000001',
};

export async function openDatabase() {
  const db = new PGlite();
  try {
    await db.exec(`create role service_role bypassrls; create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}'::jsonb);
      create function auth.uid() returns uuid language sql stable as $
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $;
      create schema storage;
      create table storage.buckets (
        id text primary key, name text not null, public boolean not null default false,
        file_size_limit bigint, allowed_mime_types text[]
      );
      create table storage.objects (
        id uuid primary key default gen_random_uuid(), bucket_id text not null references storage.buckets(id),
        name text not null, owner_id text
      );
      create function storage.foldername(object_name text) returns text[] language sql immutable as $
        select case when strpos(object_name, '/') = 0 then array[]::text[]
          else string_to_array(regexp_replace(object_name, '/[^/]*      alter default privileges in schema public grant all on tables to anon, authenticated;
      alter default privileges in schema public grant execute on functions to anon, authenticated;`);
    const folder = new URL('../supabase/migrations/', import.meta.url);
    for (const file of (await readdir(folder)).filter((item) => item.endsWith('.sql')).sort()) {
      await db.exec(await readFile(new URL(file, folder), 'utf8'));
    }

    const { organization, otherOrganization, member, reviewer, admin, outsider, workspace, otherWorkspace, task, otherTask } = ids;
    await db.query('insert into auth.users values ($1),($2),($3),($4)', [member, reviewer, admin, outsider]);
    await db.query('insert into public.profiles (id,display_name) values ($1,$5),($2,$6),($3,$7),($4,$8)',
      [member, reviewer, admin, outsider, 'Member Fixture', 'Reviewer Fixture', 'Admin Fixture', 'Outside Fixture']);
    await db.query("insert into public.organizations values ($1,'Test organization'),($2,'Other tenant')", [organization, otherOrganization]);
    await db.query(`insert into public.organization_memberships values ($1,$2,'member'),($1,$3,'reviewer'),
      ($1,$4,'admin'),($5,$6,'admin')`, [organization, member, reviewer, admin, otherOrganization, outsider]);
    await db.query("insert into public.workspaces values ($1,$2,'workspace-1'),($3,$4,'workspace-2')",
      [workspace, organization, otherWorkspace, otherOrganization]);
    await db.query(`insert into public.workspace_members values ($1,$2,$3,'member'),($1,$2,$4,'reviewer'),
      ($1,$2,$5,'admin'),($6,$7,$8,'admin')`, [workspace, organization, member, reviewer, admin, otherWorkspace, otherOrganization, outsider]);
    await db.query(`insert into public.tasks (id,workspace_id,assigned_to,title,description,priority)
      values ($1,$2,$3,'Prepare inventory summary','Count equipment and record discrepancies.',3),
        ($4,$5,$6,'Other tenant task',null,1)`, [task, workspace, member, otherTask, otherWorkspace, outsider]);
    await db.query("insert into public.integrations (workspace_id,provider) values ($1,'fixture-provider')", [workspace]);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

export function asUser(db, userId, operation) {
  return db.transaction(async (tx) => {
    await tx.exec(userId ? 'set local role authenticated' : 'set local role anon');
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? '']);
    return operation(tx);
  });
}
, ''), '/') end
      $;
      grant usage on schema auth to anon, authenticated;
      alter default privileges in schema public grant all on tables to anon, authenticated;
      alter default privileges in schema public grant execute on functions to anon, authenticated;`);
    const folder = new URL('../supabase/migrations/', import.meta.url);
    for (const file of (await readdir(folder)).filter((item) => item.endsWith('.sql')).sort()) {
      await db.exec(await readFile(new URL(file, folder), 'utf8'));
    }

    const { organization, otherOrganization, member, reviewer, admin, outsider, workspace, otherWorkspace, task, otherTask } = ids;
    await db.query('insert into auth.users values ($1),($2),($3),($4)', [member, reviewer, admin, outsider]);
    await db.query('insert into public.profiles (id,display_name) values ($1,$5),($2,$6),($3,$7),($4,$8)',
      [member, reviewer, admin, outsider, 'Member Fixture', 'Reviewer Fixture', 'Admin Fixture', 'Outside Fixture']);
    await db.query("insert into public.organizations values ($1,'Test organization'),($2,'Other tenant')", [organization, otherOrganization]);
    await db.query(`insert into public.organization_memberships values ($1,$2,'member'),($1,$3,'reviewer'),
      ($1,$4,'admin'),($5,$6,'admin')`, [organization, member, reviewer, admin, otherOrganization, outsider]);
    await db.query("insert into public.workspaces values ($1,$2,'workspace-1'),($3,$4,'workspace-2')",
      [workspace, organization, otherWorkspace, otherOrganization]);
    await db.query(`insert into public.workspace_members values ($1,$2,$3,'member'),($1,$2,$4,'reviewer'),
      ($1,$2,$5,'admin'),($6,$7,$8,'admin')`, [workspace, organization, member, reviewer, admin, otherWorkspace, otherOrganization, outsider]);
    await db.query(`insert into public.tasks (id,workspace_id,assigned_to,title,description,priority)
      values ($1,$2,$3,'Prepare inventory summary','Count equipment and record discrepancies.',3),
        ($4,$5,$6,'Other tenant task',null,1)`, [task, workspace, member, otherTask, otherWorkspace, outsider]);
    await db.query("insert into public.integrations (workspace_id,provider) values ($1,'fixture-provider')", [workspace]);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

export function asUser(db, userId, operation) {
  return db.transaction(async (tx) => {
    await tx.exec(userId ? 'set local role authenticated' : 'set local role anon');
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? '']);
    return operation(tx);
  });
}
