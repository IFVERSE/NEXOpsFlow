'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { researchTask, stages, workspaces } from './dashboard-data';

const statuses = ['To do', 'In progress', 'In review', 'Approved'] as const;
const colors = ['#92a7d8', '#2f8bff', '#ffc24a', '#1fd38a'];
const categories = ['Research', 'Content', 'Social', 'Marketing', 'Email', 'Data', 'Engineering'];
const templates = ['EdTech', 'Software team', 'Agency', 'Examtice'];
const templateIcons = ['book', 'code', 'share', 'search'];
const initialCopy = 'Top keywords: waec past questions, jamb cbt practice, neco timetable.\n\nSearch intent: students want free practice questions with answers.\n\nContent gap: exam-day tips and school-specific cut-off marks.';

type Status = typeof statuses[number];
type HistoryEntry = { label: string; note: string; at?: string; content?: string };
type Task = {
  id: string;
  title: string;
  workspace: number;
  status: Status;
  due: string;
  description?: string;
  draft?: string;
  version?: number;
  history?: HistoryEntry[];
  completed?: string;
  submitted?: string;
};
type Organization = { id: string; name: string; template: string };
type Member = { name: string; role: string; photo?: boolean };

const initialTasks: Task[] = [
  { id: researchTask, title: 'Research SEO Trends and Keywords', workspace: 0, status: 'In progress', due: '2026-12-10', description: 'Discover what students are searching for and find new opportunities. Summarise top keywords, search intent and three content gaps for Examtice.', draft: initialCopy, version: 2, history: [{ label: 'v2 submitted', note: 'Dec 9, 2026' }, { label: 'Revision requested', note: 'Add search volume.' }, { label: 'v1 submitted', note: 'Dec 8, 2026' }] },
  { id: 'newsletter', title: 'Publish weekly newsletter', workspace: 4, status: 'In progress', due: '2026-12-11' },
  { id: 'keywords', title: 'Keyword cluster report', workspace: 0, status: 'In review', due: '2026-12-09', version: 1, draft: 'Group keywords by search intent and map each cluster to a landing page.' },
  { id: 'briefs', title: 'Write 5 blog briefs', workspace: 1, status: 'To do', due: '2026-12-12' },
  { id: 'meta', title: 'Audit meta titles', workspace: 6, status: 'To do', due: '2026-12-14' },
  { id: 'schema', title: 'Homepage schema markup', workspace: 6, status: 'Approved', due: '2026-12-06', completed: '2026-12-06' },
  { id: 'social', title: 'Social calendar for December', workspace: 2, status: 'Approved', due: '2026-12-05', completed: '2026-12-05' },
];
const initialOrganization = { id: 'demo', name: 'Examtice', template: 'Examtice' };
const demoMembers: Member[] = [{ name: 'Ayuk Nicholas', role: 'Admin', photo: true }, { name: 'Team member', role: 'Supervisor' }, { name: 'Team member', role: 'Contributor' }];

export function Icon({ name, className }: { name: string; className?: string }) {
  return <span aria-hidden="true" className={className} data-icon={name} style={{ '--icon': "url('/assets/icons/" + name + ".svg')" } as CSSProperties} />;
}

function Avatar({ className = '' }: { className?: string }) {
  return <Image className={'key-avatar ' + className} src="/assets/avatar.jpg" width={48} height={48} alt="" />;
}

function dateLabel(value: string, full = false) {
  if (!value) return 'No due date';
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: full ? 'numeric' : undefined, timeZone: 'UTC' }).format(new Date(value));
}

function Heading({ title, children, action, mobileTitle }: { title: string; children: ReactNode; action?: ReactNode; mobileTitle?: string }) {
  return <header className="key-heading">
    <div><h1>{mobileTitle ? <><span className="key-desktop-title">{title}</span><span className="key-mobile-title">{mobileTitle}</span></> : title}</h1><p>{children}</p></div>
    {action}
  </header>;
}

function TaskCard({ task }: { task: Task }) {
  return <a className="task-card" href={'/#task/' + task.id}>
    <span className="key-category"><i style={{ backgroundColor: workspaces[task.workspace][3] }} />{categories[task.workspace]}</span>
    <strong>{task.title}</strong>
    <span className="task-card-meta"><span><Icon name="cal" /> {task.completed ? 'Done ' : task.due ? 'Due ' : ''}{dateLabel(task.completed || task.due)}</span><Avatar /></span>
  </a>;
}

function TaskBoard({ tasks, section, onCreate }: { tasks: Task[]; section: string; onCreate: (task: Task) => void }) {
  const [status, setStatus] = useState<Status | 'All'>(section === 'deliverables' ? 'In review' : 'All');
  const [creating, setCreating] = useState(section === 'tasks/new');
  const workspace = workspaces.findIndex((item) => item[2] === section);
  const visible = tasks.filter((task) => workspace < 0 || task.workspace === workspace);
  const shown = visible.filter((task) => status === 'All' || task.status === status);

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const title = String(fields.get('title')).trim();
    if (!title) return;
    onCreate({ id: crypto.randomUUID(), title, workspace: Number(fields.get('workspace')), due: String(fields.get('due')), description: String(fields.get('description')).trim(), status: 'To do' });
    setCreating(false);
    setStatus('All');
  }

  return <>
    <Heading title={workspace >= 0 ? workspaces[workspace][1] : section === 'deliverables' ? 'Deliverables' : 'Tasks & Workflow'} mobileTitle={section.startsWith('tasks') ? 'Tasks' : undefined}
      action={<button className="btn new-task" onClick={() => setCreating(!creating)} aria-expanded={creating} aria-label={creating ? 'Cancel new task' : 'New task'}><span aria-hidden="true">{creating ? '×' : '+'}</span> <span className="new-task-label">{creating ? 'Cancel' : 'New task'}</span></button>}>
      {workspace >= 0 ? 'Tasks in this workspace.' : section === 'deliverables' ? 'Open a task to review its deliverable.' : 'Your tasks across all workspaces.'}
    </Heading>
    {creating && <form className="card key-form task-form" onSubmit={create}>
      <label>Task name<input name="title" required maxLength={150} /></label>
      <label>Workspace<select name="workspace" defaultValue={Math.max(0, workspace)}>{workspaces.map(([, name], index) => <option key={name} value={index}>{name}</option>)}</select></label>
      <label>Due date<input name="due" type="date" /></label>
      <label className="task-description">Description<textarea name="description" rows={3} /></label>
      <button className="btn">Create task</button>
    </form>}
    <div className="task-filters" aria-label="Filter tasks">{(['All', ...statuses] as const).map((filter) => <button key={filter} aria-pressed={filter === status} onClick={() => setStatus(filter)}>{filter}</button>)}</div>
    <div className="task-board" data-filtered={status !== 'All'}>
      {statuses.filter((column) => status === 'All' || column === status).map((column) => {
        const cards = shown.filter((task) => task.status === column);
        return <section className="card task-column" key={column}>
          <h2><i style={{ background: colors[statuses.indexOf(column)] }} />{column}<small>{cards.length}</small></h2>
          {cards.map((task) => <TaskCard key={task.id} task={task} />)}
          {!cards.length && <p className="key-muted">No tasks</p>}
        </section>;
      })}
    </div>
    <div className="task-list">{shown.length ? shown.map((task) => <TaskCard key={task.id} task={task} />) : <p className="card key-muted">No tasks match this filter.</p>}</div>
  </>;
}

function TaskDetail({ task, onSave }: { task: Task; onSave: (task: Task) => void }) {
  const [draft, setDraft] = useState(task.draft ?? '');
  const [feedback, setFeedback] = useState('');
  const [message, setMessage] = useState('');
  const step = task.status === 'Approved' ? 7 : task.status === 'In review' ? 5 : task.id === researchTask ? 4 : 0;
  const version = task.version ?? 0;

  function save(action: 'draft' | 'submit' | 'approve' | 'revision') {
    if (action === 'draft') {
      onSave({ ...task, draft });
      setMessage('Draft saved.');
      return;
    }
    if (action === 'submit' && !draft.trim()) {
      setMessage('Enter a deliverable before submitting.');
      return;
    }
    if (action === 'revision' && !feedback.trim()) {
      setMessage('Add feedback before requesting a revision.');
      return;
    }
    const at = new Date().toISOString();
    const label = action === 'submit' ? 'v' + (version + 1) + ' submitted' : action === 'approve' ? 'Approved' : 'Revision requested';
    const entry = { label, note: action === 'submit' ? '' : feedback.trim(), at, content: action === 'submit' ? draft : undefined };
    onSave({
      ...task,
      status: action === 'submit' ? 'In review' : action === 'approve' ? 'Approved' : 'In progress',
      draft: action === 'submit' ? draft : task.draft,
      version: action === 'submit' ? version + 1 : version,
      submitted: action === 'submit' ? at : task.submitted,
      completed: action === 'approve' ? at : undefined,
      history: [entry, ...task.history ?? []],
    });
    setMessage(label + '.');
    setFeedback('');
  }

  return <>
    <a className="mobile-task-back" href="#tasks"><Icon name="arrow" /> Tasks</a>
    <Heading title={task.title} action={<span className="chip key-status" style={{ color: colors[statuses.indexOf(task.status)] }}>{task.status}</span>}>
      <a href="#tasks">Tasks &amp; Workflow</a> / {workspaces[task.workspace][1]}
    </Heading>
    <div className="key-split task-detail">
      <section className="card detail-editor">
        <h2 className="key-kicker">Description</h2><p>{task.description || 'No description has been added.'}</p>
        <h2 className="key-kicker">Workflow</h2>
        <p className="mobile-step">{step === 7 ? 'Workflow complete' : 'Step ' + (step + 1) + ' of 7 · ' + stages[step]}</p>
        <ol className="workflow-steps">{stages.map((stage, index) => {
          const state = index < step ? 'done' : index === step ? 'current' : 'upcoming';
          const label = state === 'done' ? 'Complete' : state === 'current' ? 'In progress' : 'Upcoming';
          return <li key={stage} className={state} aria-label={`${stage}, ${label}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="step-icon" aria-hidden="true">{state === 'upcoming' ? <i /> : <Icon name={state === 'done' ? 'check' : 'pulse'} />}</span>
            <span className="stage-label">{stage}</span>
          </li>;
        })}</ol>
        <label className="key-kicker" htmlFor="deliverable">Your deliverable</label>
        <textarea id="deliverable" value={draft} onChange={(event) => setDraft(event.target.value)} rows={7} placeholder="Write your deliverable…" />
        <p className="key-muted">Text deliverable · File uploads coming soon</p>
        <div className="key-actions task-save"><button className="btn btn-outline" onClick={() => save('draft')}>Save draft</button><button className="btn" onClick={() => save('submit')}>Submit deliverable</button></div>
        <p className="key-feedback" role="status">{message}</p>
      </section>
      <div className="key-stack">
        <section className="card">
          <h2 className="key-kicker">Details</h2>
          <div className="key-person"><Avatar /><span><strong>Ayuk Nicholas</strong><small>Developer Intern</small></span></div>
          <dl className="key-details"><div><dt>Workspace</dt><dd>{workspaces[task.workspace][1]}</dd></div><div><dt>Due</dt><dd>{dateLabel(task.due, true)}</dd></div><div><dt>Version</dt><dd>{version ? 'v' + version : '—'}</dd></div></dl>
        </section>
        <section className="card">
          <h2 className="key-kicker">Review</h2>
          <textarea aria-label="Feedback for the contributor" rows={2} value={feedback} onChange={(event) => setFeedback(event.target.value)} placeholder="Add feedback for the contributor…" />
          <div className="key-actions"><button className="btn key-approve" disabled={task.status !== 'In review'} onClick={() => save('approve')}>Approve</button><button className="btn key-revise" disabled={task.status !== 'In review'} onClick={() => save('revision')}>Request revision</button></div>
        </section>
        <section className="card">
          <h2 className="key-kicker">Version history</h2>
          <ul className="key-history">{task.history?.map(({ label, note, at, content }, index) => <li key={index}><i style={{ background: colors[label === 'Approved' ? 3 : label === 'Revision requested' ? 2 : 1] }} /><strong>{content ? <details><summary>{label}</summary><p>{content}</p></details> : label}</strong><span>{note || (at ? dateLabel(at, true) : '')}</span></li>) ?? <li className="key-muted">No submissions yet.</li>}</ul>
        </section>
      </div>
    </div>
  </>;
}

function Performance({ tasks }: { tasks: Task[] }) {
  const [period, setPeriod] = useState(30);
  const today = new Date();
  const end = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const day = 86400000;
  const start = end - day * period;
  const completed = tasks.filter((task) => task.completed && Date.parse(task.completed) >= start && Date.parse(task.completed) < end);
  const dated = completed.filter((task) => task.due);
  const onTime = dated.filter((task) => task.completed!.slice(0, 10) <= task.due).length;
  const reviewed = completed.filter((task) => task.submitted);
  const average = reviewed.length ? reviewed.reduce((total, task) => total + (Date.parse(task.completed!) - Date.parse(task.submitted!)) / day, 0) / reviewed.length : null;
  const counts = Array.from({ length: period }, (_, index) => completed.filter((task) => Date.parse(task.completed!) < start + day * (index + 1)).length);
  const points = counts.map((count, index) => (index / (period - 1) * 400) + ',' + (126 - (count / Math.max(1, completed.length)) * 110)).join(' ');

  return <>
    <Heading title="Performance Analytics" mobileTitle="Insights">Workflow records for the selected period.</Heading>
    <div className="key-metrics">
      {[['Tasks completed', completed.length], ['Avg. review time', average === null ? '—' : average.toFixed(1) + ' days'], ['On-time rate', dated.length ? Math.round(onTime / dated.length * 100) + '%' : '—']].map(([label, value]) => <div className="card" key={label}><p>{label}</p><strong>{value}</strong></div>)}
    </div>
    <div className="key-split key-analytics">
      <section className="card">
        <header className="key-row"><h2>Workflow completion</h2><select aria-label="Performance period" value={period} onChange={(event) => setPeriod(Number(event.target.value))}><option value={30}>30 days</option><option value={7}>7 days</option><option value={90}>90 days</option></select></header>
        <svg viewBox="0 0 400 138" preserveAspectRatio="none" role="img" aria-label={completed.length + ' cumulative completions over ' + period + ' days'}>
          <defs><linearGradient id="completion-area" x2="0" y2="1"><stop stopColor="#2f7bff" stopOpacity=".48" /><stop offset="1" stopColor="#2f7bff" stopOpacity="0" /></linearGradient></defs>
          <polygon points={'0,138 ' + points + ' 400,138'} fill="url(#completion-area)" />
          <polyline points={points} stroke="var(--cyan)" fill="none" strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
      </section>
      <section className="card"><h2>By workspace</h2><ul className="key-bars">{workspaces.map(([, , key, color], index) => {
        const count = completed.filter((task) => task.workspace === index).length;
        return <li key={key}><span>{categories[index]}</span><span className="key-track"><i style={{ width: (count / Math.max(1, completed.length) * 100) + '%', background: color }} /></span><strong>{count}</strong></li>;
      })}</ul></section>
    </div>
    <div className="key-pair">{[['search', 'Google Search Console'], ['perf', 'Google Analytics 4']].map(([icon, name]) => <section className="card" key={name}><div className="key-person"><Icon name={icon} /><span><h2>{name}</h2><small>OAuth connection planned.</small></span></div><span className="chip key-muted">Coming soon</span></section>)}</div>
  </>;
}

function Administration({ organizations, organization, onCreate, onSelect }: { organizations: Organization[]; organization: Organization; onCreate: (name: string, template: string) => void; onSelect: (id: string) => void }) {
  const [template, setTemplate] = useState('Examtice');
  const [message, setMessage] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const members = organization.id === 'demo' ? demoMembers : [demoMembers[0]];

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('organization')).trim();
    if (!name) return;
    if (organizations.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      setMessage('An organization with that name already exists.');
      return;
    }
    onCreate(name, template);
    setMessage(name + ' created in this browser.');
    event.currentTarget.reset();
  }

  return <>
    <Heading title="Administration">Create an organization and view its members.</Heading>
    {organizations.length > 1 && <label className="key-org-select">Active organization<select value={organization.id} onChange={(event) => onSelect(event.target.value)}>{organizations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
    <div className="key-pair">
      <form className="card key-form" onSubmit={create}>
        <h2 className="key-kicker">New organization</h2>
        <label>Organization name<input name="organization" placeholder="Examtice" required maxLength={100} /></label>
        <fieldset><legend className="key-kicker">Choose a template</legend><div className="key-templates">{templates.map((name, index) => <label key={name} className="key-template">
          <input type="radio" name="template" value={name} checked={template === name} onChange={() => setTemplate(name)} />
          <span className="nav-symbol" style={{ '--accent': ['var(--blue)', 'var(--violet)', 'var(--warning)', 'var(--success)'][index] } as CSSProperties}><Icon name={templateIcons[index]} /></span>
          <span><strong>{name}</strong><small>7 workspaces</small></span>{template === name && <Icon name="check" className="template-check" />}
        </label>)}</div></fieldset>
        <button className="btn">Create organization</button>
        <p role="status" className="key-muted">{message || 'Each organization starts with an empty task board.'}</p>
      </form>
      <section className="card">
        <header className="key-row"><h2 className="key-kicker">Members</h2><button className="btn btn-outline" aria-expanded={showInvite} onClick={() => setShowInvite(!showInvite)}>+ Invite</button></header>
        {showInvite && <p className="key-muted">Email invitations require a connected authentication service.</p>}
        <ul className="key-members">{members.map(({ name, role, photo }) => <li key={role} className="key-person">
          {photo ? <Avatar /> : <span className="key-initials">TM</span>}
          <span><strong>{name}</strong><small>{organization.name}</small></span>
          <span className="chip" style={{ color: role === 'Admin' ? 'var(--cyan)' : role === 'Supervisor' ? '#ad8cff' : '#6ba6ff' }}>{role}</span>
        </li>)}</ul>
      </section>
    </div>
  </>;
}

type WorkspaceData = { active: string; organizations: Organization[]; tasks: Record<string, Task[]> };
const seed: WorkspaceData = { active: 'demo', organizations: [initialOrganization], tasks: { demo: initialTasks } };

export function KeyPages({ section }: { section: string }) {
  const [data, setData] = useState<WorkspaceData>(seed);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const stored = localStorage.getItem('nexopsflow-workspace-v1');
      if (stored) setData(JSON.parse(stored) as WorkspaceData);
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem('nexopsflow-workspace-v1', JSON.stringify(data)); } catch {}
  }, [data, ready]);

  const list = data.tasks[data.active] ?? [];
  function updateTask(task: Task) {
    setData((current) => {
      const tasks = current.tasks[current.active] ?? [];
      const next = tasks.some((item) => item.id === task.id) ? tasks.map((item) => item.id === task.id ? task : item) : [...tasks, task];
      return { ...current, tasks: { ...current.tasks, [current.active]: next } };
    });
  }

  if (!ready) return <p className="card key-loading" role="status">Loading workspace…</p>;
  if (section === 'performance') return <Performance tasks={list} />;
  if (section === 'admin') return <Administration organizations={data.organizations} organization={data.organizations.find((item) => item.id === data.active) ?? initialOrganization}
    onSelect={(active) => setData((current) => ({ ...current, active }))}
    onCreate={(name, template) => {
      const id = crypto.randomUUID();
      setData((current) => ({ ...current, active: id, organizations: [...current.organizations, { id, name, template }] }));
    }} />;
  if (section.startsWith('task/')) {
    const task = list.find((item) => item.id === section.slice(5));
    return task ? <TaskDetail key={task.id} task={task} onSave={updateTask} /> : <div className="card"><h1>Task unavailable</h1><p>This task is outside the active organization or has been removed.</p><a href="#tasks">Back to tasks</a></div>;
  }
  return <TaskBoard key={section} tasks={list} section={section} onCreate={updateTask} />;
}
