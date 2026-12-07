'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Plus, X } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { stages, templateLabels, type Module, type Template, type Workspace } from './catalog';
import { createOrganization, createTask, initialState, readState, taskInput, transitionTask, type Action, type Organization, type Task } from './model';
import { Shell } from './shell';
import { Panel, Views, type Role } from './views';
import { cloud, getCloudData } from './cloud';

const storageKey = 'nexopsflow:v1';
type Modal = { type: 'task' | 'organization' } | { type: 'detail'; id: string };

export function Application({ active }: { active: Module }) {
  const router = useRouter();
  const [local, setLocal] = useState(initialState);
  const [session, setSession] = useState<Session | null>(null);
  const [sharedByUser, setShared] = useState<{
    userId: string;
    data: Awaited<ReturnType<typeof getCloudData>>;
  } | null>(null);
  const [cloudOrg, setCloudOrg] = useState('');
  const [busy, setBusy] = useState(false);
  const [workspace, setWorkspace] = useState('');
  const [previewRole, setRole] = useState<Role>('Admin');
  const [modal, setModal] = useState<Modal | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const shared = sharedByUser?.userId === session?.user.id ? sharedByUser?.data : null;
  const organizations = session ? shared?.organizations ?? [] : local.organizations;
  const org = organizations.find(({ id }) => id === (session ? cloudOrg : local.active)) ?? organizations[0]
    ?? createOrganization('', 'Shared workspace', 'software');
  const role = session ? shared?.roleMap[org.id] ?? 'Contributor' : previewRole;
  const selected = modal?.type === 'detail' ? org.tasks.find(({ id }) => id === modal.id) : undefined;

  useEffect(() => {
    try {
      setLocal(readState(localStorage.getItem(storageKey)));
      const savedRole = localStorage.getItem(storageKey + ':role');
      if (savedRole === 'Contributor' || savedRole === 'Supervisor') setRole(savedRole);
    } catch {
      setNotice('Browser storage is unavailable.');
    }
    if (active === 'workflows') setWorkspace(new URLSearchParams(location.search).get('workspace') ?? '');
  }, [active]);

  useEffect(() => {
    if (!cloud) return;
    const { data: { subscription } } = cloud.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    let current = true;
    setShared(null);
    if (userId) {
      getCloudData().then((data) => { if (current) setShared({ userId, data }); })
        .catch(() => { if (current) setNotice('Shared data could not be loaded. Check the Supabase setup and reload.'); });
    }
    return () => { current = false; };
  }, [userId]);

  useEffect(() => {
    if (modal && !dialog.current?.open) dialog.current?.showModal();
  }, [modal]);

  function persist(next: typeof local) {
    setLocal(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      setNotice('Changes are visible here but could not be saved in this browser.');
    }
  }
  function updateOrg(next: Organization) {
    persist({ ...local, organizations: local.organizations.map((item) => item.id === next.id ? next : item) });
  }
  async function writeShared(operation: () => Promise<void>, message: string) {
    if (busy || !userId) return;
    setBusy(true);
    try {
      await operation();
      close();
      setNotice(message);
      try { setShared({ userId, data: await getCloudData() }); }
      catch { setNotice(`${message} Shared data could not be refreshed. Reload to see the saved change.`); }
    } catch (problem) {
      const detail = problem && typeof problem === 'object' && 'message' in problem ? String(problem.message) : 'Please try again.';
      setError(detail);
      setNotice(detail);
    } finally {
      setBusy(false);
    }
  }
  function show(next: Modal) { setError(''); setModal(next); }
  function close() { dialog.current?.close(); }
  function selectOrg(id: string) {
    setWorkspace('');
    if (active === 'workflows') router.replace('/workflows');
    if (session) setCloudOrg(id);
    else persist({ ...local, active: id });
  }
  function openWorkspace(item: Workspace) {
    setWorkspace(item.id);
    router.push(`/workflows?workspace=${encodeURIComponent(item.id)}`);
  }
  function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = taskInput.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!result.success || !org.workspaces.some(({ id }) => id === result.data.workspace)) {
      setError('Enter a 3–100 character title, choose a workspace and stage, and use a valid date.');
      return;
    }
    const client = cloud;
    if (client && session) {
      const input = result.data;
      void writeShared(async () => {
        const { error } = await client.from('workflow_tasks').insert({ ...input, org_id: org.id, due: input.due || null });
        if (error) throw error;
      }, 'Task created.');
      return;
    }
    setNotice('Task created.');
    updateOrg({ ...org, tasks: [createTask(result.data, crypto.randomUUID()), ...org.tasks] });
    close();
  }
  function addOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name') ?? '').trim();
    const template = String(data.get('template') ?? '');
    if (name.length < 2 || name.length > 60 || !Object.hasOwn(templateLabels, template) ||
      organizations.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      setError('Enter a unique organization name and select a template.');
      return;
    }
    const next = createOrganization(crypto.randomUUID(), name, template as Template);
    const client = cloud;
    if (client && session) {
      void writeShared(async () => {
        const { data, error } = await client.rpc('create_organization', { org_name: next.name, org_template: next.template, initial_workspaces: next.workspaces });
        if (error) throw error;
        setCloudOrg(data);
      }, 'Organization created.');
      return;
    }
    setWorkspace('');
    setNotice('Organization created.');
    persist({ active: next.id, organizations: [...local.organizations, next] });
    close();
  }
  function perform(action: Action, text = '') {
    if (!selected || (role === 'Contributor' && (action === 'approve' || action === 'revise'))) return;
    try {
      const task = transitionTask(selected, action, text, new Date().toISOString());
      const client = cloud;
      if (client && session) {
        void writeShared(async () => {
          const { error } = await client.rpc('transition_task', { target_org: org.id, target_task: task.id, action, details: text });
          if (error) throw error;
        }, `Task updated to ${task.status.toLowerCase()}.`);
        return;
      }
      setNotice(`Task updated to ${task.status.toLowerCase()}.`);
      updateOrg({ ...org, tasks: org.tasks.map((item) => item.id === task.id ? task : item) });
      close();
    } catch {
      setError(action === 'submit' ? 'Enter a deliverable of 10–8,000 characters.' : 'Enter a valid review comment.');
    }
  }
  function changeRole(value: Role) {
    setRole(value);
    try { localStorage.setItem(storageKey + ':role', value); }
    catch { setNotice('The preview role could not be saved.'); }
  }
  function addWorkspace(name: string, description: string) {
    const item = { id: crypto.randomUUID(), name, description };
    const client = cloud;
    if (client && session) {
      void writeShared(async () => {
        const { error } = await client.from('workspaces').insert({ ...item, org_id: org.id });
        if (error) throw error;
      }, 'Workspace added.');
    } else {
      updateOrg({ ...org, workspaces: [...org.workspaces, item] });
      setNotice('Workspace added.');
    }
  }

  const newTask = () => {
    if (org.id) show({ type: 'task' });
    else setNotice('Create or join a shared organization first.');
  };
  const openTask = ({ id }: Task) => show({ type: 'detail', id });
  const title = modal?.type === 'task' ? 'New task' : modal?.type === 'organization' ? 'Add organization' : selected?.title ?? 'Task details';
  const auth = <Account session={session} />;
  return <Shell active={active} org={org} organizations={organizations} changeOrganization={selectOrg}
    openWorkspace={openWorkspace} openTask={openTask} newTask={newTask} connected={!!session}>
    {session && !org.id ? <>
      <Panel title={shared ? 'Create a shared organization' : 'Loading shared data'} detail="Shared records are kept in Supabase.">
        {shared && <button className="ops-button ops-primary" onClick={() => show({ type: 'organization' })}><Plus /> Add organization</button>}
      </Panel>
      {auth}
    </> : <Views active={active} org={org} tasks={org.tasks} workspace={org.workspaces.some(({ id }) => id === workspace) ? workspace : ''}
      setWorkspace={setWorkspace} role={role} setRole={changeRole} openTask={openTask} newTask={newTask}
      addOrg={() => show({ type: 'organization' })}
      addWorkspace={addWorkspace} auth={auth} session={session} />}
    {notice && <div className="ops-toast" role="status">{notice}<button aria-label="Dismiss notice" onClick={() => setNotice('')}><X /></button></div>}
    <dialog className="ops-dialog" ref={dialog} aria-labelledby="ops-dialog-title" onClose={() => setModal(null)}>
      <header><h2 id="ops-dialog-title">{title}</h2><button className="ops-icon" type="button" aria-label="Close dialog" onClick={close}><X /></button></header>
      {modal?.type === 'task' && <form className="ops-form" onSubmit={addTask}>
        <label>Task title<input name="title" required minLength={3} maxLength={100} placeholder="What needs to be done?" /></label>
        <label>Workspace<select name="workspace" defaultValue={workspace}>{org.workspaces.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
        <div className="ops-form-grid">
          <label>Stage<select name="stage">{stages.map((stage) => <option key={stage}>{stage}</option>)}</select></label>
          <label>Due date <small>Optional</small><input name="due" type="date" /></label>
        </div>
        <button className="ops-button ops-primary" disabled={busy}><Plus /> Create task</button>
      </form>}
      {modal?.type === 'organization' && <form className="ops-form" onSubmit={addOrganization}>
        <label>Organization name<input name="name" required minLength={2} maxLength={60} /></label>
        <label>Workspace template<select name="template" defaultValue="software">{Object.entries(templateLabels).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <button className="ops-button ops-primary" disabled={busy}><Plus /> Create organization</button>
      </form>}
      {selected && <div className="ops-task-detail">
        <p>{selected.stage} · <strong>{selected.status}</strong>{selected.due && ` · Due ${selected.due}`}</p>
        {selected.review && <p className="ops-result">Revision requested. {selected.review}</p>}
        {selected.status === 'Planned' && <button className="ops-button ops-primary" disabled={busy} onClick={() => perform('start')}>Start task <ArrowRight /></button>}
        {['In progress', 'Revision requested'].includes(selected.status) && <form className="ops-form" onSubmit={(event) => {
          event.preventDefault();
          perform('submit', String(new FormData(event.currentTarget).get('body') ?? ''));
        }}>
          <label>Deliverable<textarea rows={5} name="body" required minLength={10} maxLength={8000} placeholder="Paste the work, notes, or evidence links." /></label>
          <button className="ops-button ops-primary" disabled={busy}>Submit for review <ArrowRight /></button>
        </form>}
        {selected.status === 'In review' && role !== 'Contributor' && <form className="ops-form" onSubmit={(event) => {
          event.preventDefault();
          perform('revise', String(new FormData(event.currentTarget).get('review') ?? ''));
        }}>
          <button type="button" className="ops-button ops-primary" disabled={busy} onClick={() => perform('approve')}>Approve deliverable</button>
          <label>Revision comment<textarea rows={3} name="review" required minLength={3} maxLength={2000} /></label>
          <button className="ops-button ops-secondary" disabled={busy}>Request revision</button>
        </form>}
        {selected.status === 'In review' && role === 'Contributor' && <p>Awaiting a supervisor review.</p>}
        {selected.versions.length > 0 && <section className="ops-history"><h3>Version history</h3>
          {selected.versions.map(({ date, body }, index) => <details key={`${date}-${index}`} open={index === selected.versions.length - 1}>
            <summary>Version {index + 1} <time dateTime={date}>{date.slice(0, 10)}</time></summary><p>{body}</p>
          </details>)}
        </section>}
      </div>}
      {error && <p className="ops-error" role="alert">{error}</p>}
    </dialog>
  </Shell>;
}

function Account({ session }: { session: Session | null }) {
  const client = cloud;
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const { error } = await client.auth.signInWithPassword({ email: String(form.get('email')), password: String(form.get('password')) });
      setMessage(error ? error.message : '');
    } catch { setMessage('Could not reach Supabase Auth.'); }
    finally { setBusy(false); }
  }
  return <Panel title="Shared account" detail="Supabase Auth and organization access">
    {!client ? <p className="ops-note">Not connected. Configure the Supabase URL and publishable key in the deployment.</p>
      : session ? <><p className="ops-note">Signed in as {session.user.email}</p>
        <button className="ops-button ops-secondary" onClick={async () => {
          try {
            const { error } = await client.auth.signOut();
            setMessage(error?.message ?? '');
          } catch { setMessage('Could not reach Supabase Auth.'); }
        }}>Sign out</button></>
        : <form className="ops-form ops-inline-form" onSubmit={signIn}>
          <label>Email<input name="email" type="email" required autoComplete="username" /></label>
          <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
          <button className="ops-button ops-primary" disabled={busy}>Sign in</button>
        </form>}
    {message && <p className="ops-result" role="status">{message}</p>}
  </Panel>;
}
