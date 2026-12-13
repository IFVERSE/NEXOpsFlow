'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import { WORKSPACES } from '@/lib/workspaces';

type Member = {
  id: string;
  email: string | null;
  protected: boolean;
  role: string;
  last_login: string | null;
};
type Change = {
  id: string;
  subject: string;
  actor: string;
  previous_role: string | null;
  new_role: string | null;
  created_at: string;
};

const roles = ['member', 'operator', 'reviewer', 'admin'];

export default function Members({ tenant, directory, assignments }: {
  assignments: {subject:string; workspace_key:string; assigned_role:string}[] | null;
  tenant: string; directory: { members: Member[]; changes: Change[] };
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const { members, changes } = directory;
  const visible = members.filter(member =>
    [member.email, member.role].join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  async function save(email: string, before: string | null, after: string | null) {
    if (saving || !email) return;
    if (before === after) return setMessage('Choose a different role first.');
    const question = after ? 'Assign ' + email + ' the organization role ' + after + '?'
      : 'Remove ' + email + ' from this organization and its workspaces? Their login account will remain.';
    if (!window.confirm(question)) return;
    setSaving(true);
    setMessage('Saving changes…');
    try {
      await createClient().rpc('admin_set_member', {
        tenant, account_email: email, expected_role: before, next_role: after,
      }).throwOnError();
      setMessage(after ? email + ' is now an organization ' + after + '.' : 'Membership removed.');
    } catch {
      setMessage('Change not confirmed. Check that the account is verified and the current role is correct.');
    } finally {
      setSaving(false);
      router.refresh();
    }
  }

  return <>
    <div className="grid gap-4 sm:grid-cols-3">
      {[
        ['Organization members', members.length],
        ['Organization admins', members.filter(member => member.role === 'admin').length],
        ['Reviewers', members.filter(member => member.role === 'reviewer').length],
      ].map(([label, count]) => <div key={label} className="card p-5">
        <p>{label}</p><strong className="text-3xl">{count}</strong>
      </div>)}
      {!assignments && <p role="alert">Workspace assignments unavailable.</p>}
    </div>
    <section className="card key-form p-5">
      <h2>Add an existing user</h2>
      <p>Use a verified account email. Organization roles control request access, not workspace roles or Super Admin privileges.</p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void save(String(form.get('email')).trim(), null, String(form.get('role')));
      }}>
        <label className="grow">Email<input type="email" name="email" required maxLength={254} /></label>
        <label>Role<select name="role">{roles.map(role => <option key={role}>{role}</option>)}</select></label>
        <button className="btn" disabled={saving}>Add member</button>
      </form>
      <p role="status">{message}</p>
    </section>
    <section className="card key-form p-5">
      <h2>Member directory</h2>
      <label>Search by email or role<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
      {!visible.length && <p>No matching members.</p>}
      {visible.map(member => <div key={member.id} className="flex flex-wrap items-center gap-3 border-t border-white/10 py-3">
        <div className="grow min-w-0 break-all">
          <strong>{member.email ?? member.id}</strong>
          <p>{member.role} · Last sign-in: {member.last_login ? new Date(member.last_login).toUTCString() : 'Never'}</p>
        </div>
        {member.protected ? <span>Super Admin · protected</span> : member.email &&
          <form key={member.role} className="flex flex-wrap gap-2 items-center" onSubmit={event => {
            event.preventDefault();
            void save(member.email ?? '', member.role, String(new FormData(event.currentTarget).get('role')));
          }}>
            <select name="role" aria-label={'Role for ' + member.email} defaultValue={member.role}>
              {roles.map(role => <option key={role}>{role}</option>)}
            </select>
            <button className="btn btn-outline" disabled={saving}>Save role</button>
            <button className="btn btn-outline" type="button" disabled={saving}
              onClick={() => save(member.email ?? '', member.role, null)}>Remove</button>
          </form>}
        {!member.protected && assignments && <details className="w-full">
          <summary>Workspace assignments</summary>
          {WORKSPACES.map(space => {
            const before = assignments.find(a=>a.workspace_key===space.key && a.subject===member.id)?.assigned_role;
            return <form key={space.key + before} className="flex flex-wrap items-end gap-2 py-2" onSubmit={async e=>{
              e.preventDefault();
              const next = String(new FormData(e.currentTarget).get('role')) || null;
              if (saving || next === (before ?? null) || !window.confirm('Change access to ' + space.name + ' for ' + member.email + '?')) return;
              setSaving(true);
              try {
                await createClient().rpc('assign_workspace', {tenant, subject: member.id, workspace_key: space.key,
                  expected_role:before ?? null, next_role:next}).throwOnError();
                setMessage('Workspace access updated.');
              } catch { setMessage('Access not changed. Refresh the directory and retry.'); }
              finally { setSaving(false); router.refresh(); }
            }}>
              <label>{space.name}<select name="role" defaultValue={before ?? ''}>
                <option value="">No access</option><option>member</option><option>reviewer</option><option>admin</option>
              </select></label>
              <button disabled={saving} className="btn btn-outline">Save access</button>
            </form>;
          })}
        </details>}
      </div>)}
    </section>
    <section className="card key-form p-5">
      <h2>Recent access changes</h2>
      {!changes.length && <p>No membership changes recorded yet.</p>}
      {changes.map(change => <div className="break-all" key={change.id}>
        <strong>{change.subject}</strong> · {change.previous_role ?? 'Not a member'} → {change.new_role ?? 'Removed'}
        <p>{change.actor} · {new Date(change.created_at).toUTCString()}</p>
      </div>)}
    </section>
  </>;
}
