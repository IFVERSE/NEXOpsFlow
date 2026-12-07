import Link from 'next/link';
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, BookOpen, CheckCircle2, ClipboardList, Database, GitPullRequest,
  Layers3, Plus, Search, Sparkles, Target, TrendingUp, Workflow,
} from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { z } from 'zod';
import type { Session } from '@supabase/supabase-js';
import { modules, roleNames, stages, TAGLINE, templateLabels, type Module, type Template } from './catalog';
import { icons } from './icons';
import { statuses, type Organization, type Task } from './model';

export type Role = typeof roleNames[number];
type Props = {
  active: Module;
  org: Organization;
  tasks: Task[];
  workspace: string;
  setWorkspace: (id: string) => void;
  role: Role;
  setRole: (role: Role) => void;
  addOrg: () => void;
  addWorkspace: (name: string, description: string) => void;
  openTask: (task: Task) => void;
  newTask: () => void;
  auth: ReactNode;
  session: Session | null;
};

const descriptions: Partial<Record<Module, string>> = {
  workspaces: 'Organize the people and responsibilities behind each outcome.',
  workflows: 'Plan work, move it through the operational cycle, and hand it over for review.',
  intelligence: 'Use research inputs, source evidence, and AI support to inform decisions.',
  validation: 'Check and standardize records before they enter a workflow.',
  deliverables: 'Review submissions and follow each deliverable’s version history.',
  growth: 'Coordinate visibility, acquisition, and product improvements.',
  analytics: 'Track workflow progress and connect sources for growth measurement.',
  knowledge: 'Find the project context, operating cycle, and implementation references.',
  administration: 'Manage browser organizations and preview how workspace access will work.',
};

export function Panel({ title, detail, action, children, className = '' }: {
  title: string; detail?: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return <section className={`ops-panel ${className}`}><header><div><h2>{title}</h2>{detail && <p>{detail}</p>}</div>{action}</header>{children}</section>;
}

function Empty({ icon = 'workflows', title, detail, action }: { icon?: Module; title: string; detail: string; action?: ReactNode }) {
  const Icon = icons[icon];
  return <div className="ops-empty"><div><Icon /></div><h3>{title}</h3><p>{detail}</p>{action}</div>;
}

function Status({ status }: { status: Task['status'] }) {
  return <span className="ops-status" data-status={status}><i />{status}</span>;
}

function TaskList({ tasks, openTask, org }: Pick<Props, 'tasks' | 'openTask' | 'org'>) {
  return <div className="ops-list">
    {tasks.map((task) => <button className="ops-row" type="button" key={task.id} onClick={() => openTask(task)}>
      <span className="ops-row-icon"><ClipboardList /></span>
      <span><strong>{task.title}</strong><small>{org.workspaces.find(({ id }) => id === task.workspace)?.name ?? 'Workspace'} · {task.stage}{task.due && ` · Due ${task.due}`}</small></span>
      <Status status={task.status} /><ArrowUpRight className="ops-row-arrow" aria-hidden="true" />
    </button>)}
  </div>;
}

function taskCount(count: number) {
  return `${count} ${count === 1 ? 'task' : 'tasks'}`;
}

function Flow({ tasks }: { tasks: Task[] }) {
  return <ol className="ops-flow">{stages.map((stage, index) =>
    <li key={stage}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{stage}</strong><small>{taskCount(tasks.filter((task) => task.stage === stage).length)}</small></div></li>)}</ol>;
}

function Workspaces({ org, tasks, setWorkspace }: Pick<Props, 'org' | 'tasks' | 'setWorkspace'>) {
  return <div className="ops-workspaces">{org.workspaces.map((item, index) =>
    <Link key={item.id} href={`/workflows?workspace=${encodeURIComponent(item.id)}`} className="ops-workspace" onClick={() => setWorkspace(item.id)}>
      <span className={`ops-tile ops-tone-${index % 4}`}><Layers3 /></span><ArrowUpRight className="ops-workspace-arrow" />
      <strong>{item.name}</strong><p>{item.description}</p><small>{taskCount(tasks.filter((task) => task.workspace === item.id).length)}</small>
    </Link>)}</div>;
}

function Overview({ org, tasks, setWorkspace, openTask, newTask }: Props) {
  const metrics = [
    { label: 'Workspaces', value: org.workspaces.length, Icon: Layers3, detail: 'Configured for this organization' },
    { label: 'Workflow tasks', value: tasks.length, Icon: Workflow, detail: 'Across visible workspaces' },
    { label: 'Awaiting review', value: tasks.filter(({ status }) => status === 'In review').length, Icon: GitPullRequest, detail: 'Submitted deliverables' },
    { label: 'Approved', value: tasks.filter(({ status }) => status === 'Approved').length, Icon: CheckCircle2, detail: 'Completed reviews' },
  ];
  return <>
    <section className="ops-hero">
      <div className="ops-hero-orbit" aria-hidden="true"><i/><i/><i/><i/><b/><b/><b/></div>
      <div className="ops-hero-content"><span className="ops-hero-label"><i /> ORGANIZATION OVERVIEW</span>
        <h1>{org.name} operations</h1><p>{TAGLINE}</p>
        <Link className="ops-button ops-hero-button" href="/workflows">Open workflows <ArrowRight /></Link>
      </div>
    </section>
    <div className="ops-metrics">{metrics.map(({ label, value, Icon, detail }, index) =>
      <article className="ops-metric" key={label}><span className={`ops-tile ops-tone-${index}`}><Icon /></span><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>)}</div>
    <div className="ops-overview-grid">
      <Panel title="Workflow queue" detail="Open a task to begin work or review a deliverable." action={<Link className="ops-inline" href="/workflows">View all <ArrowRight /></Link>}>
        {tasks.length ? <TaskList org={org} tasks={tasks.slice(0, 5)} openTask={openTask} /> : <Empty title="No tasks yet" detail="Create the first task for this organization." action={<button className="ops-button ops-secondary" onClick={newTask}><Plus /> New task</button>} />}
      </Panel>
      <Panel title="Operational cycle" detail="Follow the work from research to improvement." className="ops-cycle-panel">
        <Flow tasks={tasks} />
      </Panel>
    </div>
    <Panel title="Workspaces" detail="Find work by responsibility." action={<Link className="ops-inline" href="/workspaces">Browse <ArrowRight /></Link>}><Workspaces org={org} tasks={tasks} setWorkspace={setWorkspace} /></Panel>
  </>;
}

function WorkflowView({ org, tasks, workspace, setWorkspace, openTask }: Props) {
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const matches = tasks.filter((task) => (!workspace || task.workspace === workspace) &&
    (!status || task.status === status) && task.title.toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <Panel title="Operational cycle"><Flow tasks={tasks} /></Panel>
    <Panel title="Tasks" detail={`${matches.length} matching tasks`}>
      <div className="ops-filters">
        <label><Search /><input aria-label="Filter tasks by title" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filter tasks…" /></label>
        <select aria-label="Filter by workspace" value={workspace} onChange={(event) => setWorkspace(event.target.value)}>
          <option value="">All workspaces</option>{org.workspaces.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
        <select aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option>{statuses.map((value) => <option key={value}>{value}</option>)}
        </select>
      </div>
      {matches.length ? <TaskList org={org} tasks={matches} openTask={openTask} /> : <Empty title="No matching tasks" detail="Try adjusting the filters or add a new task." />}
    </Panel>
  </>;
}

const dataRecord = z.object({ name: z.string().trim().min(2).max(120), source: z.url({ protocol: /^https?$/ }) });
function Validation() {
  const [result, setResult] = useState<{ slug?: string; text: string } | null>(null);
  function validate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const record = dataRecord.safeParse({ name: data.get('name'), source: data.get('source') });
    if (!record.success) { setResult({ text: 'Enter a 2–120 character name and an absolute HTTPS or HTTP source URL.' }); return; }
    const slug = record.data.name.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    setResult(slug ? { slug, text: 'Record format is valid. Verify the source before approval.' } : { text: 'The name needs a letter or digit for the identifier.' });
  }
  return <Panel title="Validate a record" detail="Check the source URL format and generate a standard identifier.">
    <form className="ops-form ops-inline-form" onSubmit={validate}>
      <label>Record name<input name="name" required maxLength={120} placeholder="e.g. JAMB UTME" /></label>
      <label>Source URL<input name="source" type="url" required placeholder="https://…" /></label>
      <button className="ops-button ops-primary"><CheckCircle2 /> Validate record</button>
    </form>
    {result && <p className="ops-result" role="status">{result.text} {result.slug && <code>{result.slug}</code>}</p>}
  </Panel>;
}

function Administration({ org, role, setRole, addOrg, addWorkspace, auth, session }: Props) {
  const [workspaceNotice, setWorkspaceNotice] = useState('');
  return <div className="ops-overview-grid">
    <Panel title="Organization" detail={org.name} action={<button className="ops-button ops-secondary" onClick={addOrg}><Plus /> Add organization</button>}>
      <dl className="ops-properties"><div><dt>Template</dt><dd>{templateLabels[org.template as Template]}</dd></div><div><dt>Storage</dt><dd>{session ? 'Supabase' : 'This browser'}</dd></div><div><dt>Workspaces</dt><dd>{org.workspaces.length}</dd></div></dl>
      {(!session || role === 'Admin') && <form className="ops-form ops-inline-form" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const name = String(form.get('name') ?? '').trim();
        const description = String(form.get('description') ?? '').trim();
        if (name.length < 2 || !description || org.workspaces.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
          setWorkspaceNotice('Enter a unique workspace name with at least two characters and a responsibility.');
          return;
        }
        addWorkspace(name, description);
        event.currentTarget.reset();
        setWorkspaceNotice('');
      }}>
        <label>Workspace name<input name="name" required maxLength={70} /></label>
        <label>Responsibility<input name="description" required maxLength={180} /></label>
        <button className="ops-button ops-secondary"><Plus /> Add workspace</button>
      </form>}
      {workspaceNotice && <p className="ops-result" role="status">{workspaceNotice}</p>}
    </Panel>
    <Panel title={session ? 'Organization access' : 'Access preview'} detail={session ? 'Your current membership' : 'Preview workflow permissions on this browser.'}>
      {session ? <p className="ops-note">Role: {role}</p> : <>
        <label className="ops-form">Role<select value={role} onChange={(event) => setRole(event.target.value as Role)}>{roleNames.map((name) => <option key={name}>{name}</option>)}</select></label>
        <p className="ops-note">The access preview controls local review actions. Shared accounts and organization access require a Supabase connection.</p>
      </>}
      <details className="ops-details"><summary>Integration setup</summary><p>Configure Supabase Auth and apply the database migration before using organization data across devices. See the platform setup guide in the repository.</p><a href="https://github.com/IFVERSE/EXAMTICE-SEO-SETUP/blob/main/docs/NEXOPSFLOW.md">Open setup guide <ArrowUpRight /></a></details>
    </Panel>
    {auth}
  </div>;
}

function Intelligence({ org, session }: Pick<Props, 'org' | 'session'>) {
  const [response, setResponse] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || pending) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    setResponse('');
    try {
      const request = await fetch('/api/research', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orgId: org.id, question: form.get('question'), evidence: form.get('evidence') }),
      });
      const result = await request.json();
      if (request.ok && typeof result.brief === 'string') setResponse(result.brief);
      else setError(result.error ?? 'The research request failed.');
    } catch { setError('Could not reach the research service.'); }
    finally { setPending(false); }
  }
  return <Panel title="Grok research assistant" detail="Draft a research brief from evidence you provide.">
    {!session ? <Empty icon="intelligence" title="Not connected" detail="Sign in to a shared organization to use configured research tools." action={<Link href="/administration" className="ops-button ops-secondary"><Sparkles /> View integration setup</Link>} />
      : <form className="ops-form" onSubmit={submit}>
        <label>Research question<input name="question" required minLength={10} maxLength={600} /></label>
        <label>Source notes and links<textarea name="evidence" rows={5} required minLength={10} maxLength={4000} /></label>
        <button className="ops-button ops-primary" disabled={pending}><Sparkles /> {pending ? 'Generating…' : 'Generate brief'}</button>
      </form>}
    {error && <p className="ops-error" role="alert">{error}</p>}
    {response && <pre className="ops-brief" tabIndex={0}>{response}</pre>}
  </Panel>;
}

function Analytics({ tasks }: { tasks: Task[] }) {
  return <div className="ops-overview-grid">
    <Panel title="Task status" detail="Counts from this organization’s workflow records.">
      <ul className="ops-bars">{statuses.map((status) => {
        const total = tasks.filter((task) => task.status === status).length;
        return <li key={status}><span>{status}</span><progress value={total} max={tasks.length || 1} aria-label={status} /><strong>{total}</strong></li>;
      })}</ul>
    </Panel>
    <Panel title="Growth measurement" detail="Search Console, GA4, and performance sources."><Empty icon="analytics" title="Not connected" detail="Connect a measurement source to display traffic, search visibility and conversions." action={<Link className="ops-button ops-secondary" href="/administration">View integration setup <ArrowRight /></Link>} /></Panel>
  </div>;
}

export function Views(props: Props) {
  const { active, org, tasks, openTask, newTask } = props;
  if (active === 'overview') return <Overview {...props} />;
  let view: ReactNode;
  switch (active) {
    case 'workspaces': view = <Panel title="Functional workspaces" detail={`${org.workspaces.length} configured for ${org.name}`} action={<Link className="ops-inline" href="/administration">Manage <ArrowRight /></Link>}><Workspaces {...props} /></Panel>; break;
    case 'workflows': view = <WorkflowView {...props} />; break;
    case 'validation': view = <Validation />; break;
    case 'deliverables': {
      const submitted = tasks.filter((task) => task.versions.length > 0);
      view = <Panel title="Submissions" detail="Open a submission to inspect versions, approve it or request a revision.">
        {submitted.length ? <TaskList org={org} tasks={submitted} openTask={openTask} /> : <Empty icon="deliverables" title="No submissions yet" detail="Start a task and submit its deliverable to begin review." action={<Link className="ops-inline" href="/workflows">Open workflows <ArrowRight /></Link>} />}
      </Panel>; break;
    }
    case 'intelligence': view = <Intelligence key={org.id} org={org} session={props.session} />; break;
    case 'growth': view = <div className="ops-overview-grid">
      <Panel title="Growth work" detail="Tasks in the Promote and Measure stages.">{tasks.some(({ stage }) => stage === 'Promote' || stage === 'Measure') ? <TaskList org={org} tasks={tasks.filter(({ stage }) => stage === 'Promote' || stage === 'Measure')} openTask={openTask} /> : <Empty icon="growth" title="No growth tasks yet" detail="Add a task in Promote or Measure to build the growth queue." />}</Panel>
      <Panel title="Implementation references"><div className="ops-references"><Link href="/case-study"><Target /> Examtice SEO case study <ArrowUpRight /></Link><Link href="/analytics"><TrendingUp /> Measurement sources <ArrowDownRight /></Link></div></Panel>
    </div>; break;
    case 'analytics': view = <Analytics tasks={tasks} />; break;
    case 'knowledge': view = <div className="ops-overview-grid">
      <Panel title="Operating model" detail="A shared cycle for planning, approval and delivery."><Flow tasks={tasks} /></Panel>
      <Panel title="Guides and case study"><div className="ops-references">
        <Link href="/case-study"><BookOpen /> Examtice SEO implementation <ArrowUpRight /></Link>
        <a href="https://github.com/IFVERSE/EXAMTICE-SEO-SETUP/blob/main/README.md#start-here"><ClipboardList /> Supervisor handoff <ArrowUpRight /></a>
        <a href="https://github.com/IFVERSE/EXAMTICE-SEO-SETUP/blob/main/docs/NEXOPSFLOW.md"><Database /> Platform setup <ArrowUpRight /></a>
      </div></Panel>
    </div>; break;
    case 'administration': view = <Administration {...props} />; break;
  }
  return <><header className="ops-page-head"><div><h1>{modules.find(([id]) => id === active)?.[1]}</h1><p>{descriptions[active]}</p></div>
    {active === 'workflows' && <button className="ops-button ops-secondary" onClick={newTask}><Plus /> Add task</button>}
  </header>{view}</>;
}
