'use client';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import type { PRIMARY_NAVIGATION } from '@/lib/workspaces';
import { NavigationLink } from '@/components/ui/navigation-link';
import { ThemeToggle } from './theme-toggle';
import { activity, periods, researchTask, stages, stats, workspaces } from './dashboard-data';

const DemoSection = dynamic(() => import('./demo-section').then((module) => module.DemoSection));
const RequestCentre = dynamic(() => import('./request-centre').then((module) => module.RequestCentre));

type Navigation = typeof PRIMARY_NAVIGATION[number]['key'];
type Destination = 'overview' | 'requests' | 'workflow' | 'deliverables' | 'performance' | 'documentation' | 'profile' | 'workspaces' | typeof workspaces[number][2] | typeof stats[number][5];
type DetailView = Exclude<Destination, 'overview' | 'performance'> | 'activity' | 'features' | 'system' | 'help' | 'support';
type View = Destination | Navigation | DetailView | 'search' | 'menu' | 'new-task' | 'research-task';

const aliases: ReadonlyMap<View, string> = new Map([
  ['workspaces', '/workspace'], ['workflow', '/tasks'], ['documentation', '/knowledge'],
]);

const mobileNavigation = [
  ['home', 'Home', 'overview'],
  ['folder', 'Workspace', 'workspace'],
  ['tasks', 'Tasks', 'workflow'],
  ['perf', 'Insights', 'performance'],
] as const;

const accent = (color: string) => ({ '--accent': color }) as CSSProperties;

function Icon({ name, className }: { name: string; className?: string }) {
  return <span aria-hidden="true" className={className} data-icon={name} style={{ '--icon': `url('/assets/icons/${name}.svg')` } as CSSProperties} />;
}

function Activity({ id }: { id?: string }) {
  return (
    <ul className="activity" id={id}>
      {activity.map(([title, who, when, status, color]) => (
        <li key={title}>
          <span className="activity-dot" style={accent(color)} />
          <div><strong>{title}</strong><small>By {who} • {when}</small></div>
          <span className={`chip ${status.toLowerCase()}`}>{status}</span>
        </li>
      ))}
    </ul>
  );
}

const detailContent: Partial<Record<DetailView, [string, ReactNode]>> = {
  research: ['Research SEO Trends and Keywords', <>
    <p>Research &amp; Intelligence · Due Dec 10, 2026</p>
    <ol><li>Collect student search queries.</li><li>Group search terms by intent.</li><li>Prepare the keyword opportunities brief.</li></ol>
  </>],
  workflow: ['Workflow Progress', <>
    <p>Implement is in progress. Four of seven stages are complete.</p>
    <ol>{stages.map((stage) => <li key={stage}>{stage}</li>)}</ol>
  </>],
  activity: ['Recent Activity', <Activity />],
  deliverables: ['Deliverables', <ul><li>Research brief · Approved</li><li>Editorial draft · Pending review</li></ul>],
  features: ['Explore Features', <ul><li>Organize work in dedicated workspaces.</li><li>Track work from research through promotion.</li><li>Review deliverables and monitor performance.</li></ul>],
  system: ['System Status', <p>Service health checks are pending integration. The Request Centre reports the status of its local execution service.</p>],
  profile: ['Demo profile', <><p>Ayuk Nicholas · Developer Intern · Examtice workspace</p><p><a href="/sign-in">Workspace sign-in</a></p></>],
  help: ['Help', <p>Use Ctrl + K to find a workspace or dashboard section. Press Escape to close a dialog.</p>],
  documentation: ['Knowledge Centre', <p>Use My Workspace to find your assignment and Workflow Progress to check the current stage.</p>],
  support: ['Support', <p>For help with this preview, contact the IRIS Tech and Media LTD project team.</p>],
};

for (const [, label, key] of workspaces) {
  detailContent[key] ??= [label, <p>This workspace is part of the dashboard preview. Its tasks will appear when workspace data is connected.</p>];
}
for (const [, label, value, change, , key] of stats) {
  detailContent[key] = [label, <p>Sample dashboard total <strong>{value}</strong> · {change}</p>];
}

export default function Dashboard({ children, showSettings, primaryNavigation }: {
  children: ReactNode;
  showSettings: boolean;
  primaryNavigation: typeof PRIMARY_NAVIGATION;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isHome = pathname === '/';
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [view, setView] = useState<DetailView | 'search' | 'menu' | null>(null);
  const [query, setQuery] = useState('');
  const [section, setSection] = useState('overview');
  const [selection, setSelection] = useState(0);
  const [period, setPeriod] = useState<keyof typeof periods>(30);
  const { points, metrics } = periods[period];
  const coordinates = points.map((pair) => pair.join(',')).join(' ');
  const commands: { group: string; icon: string; label: string; target: View }[] = [
    ...primaryNavigation.map(({ icon, label, key: target }) => ({ group: 'Routes', icon, label, target })),
    { group: 'Actions', icon: 'list', label: 'Request Centre', target: 'requests' },
    ...(isHome ? workspaces.map(([icon, label, target]) => ({ group: 'Demo workspaces', icon, label, target })) : []),
    { group: 'Actions', icon: 'tasks', label: 'Create task', target: 'new-task' },
    { group: 'Actions', icon: 'arrow', label: 'Submit deliverable', target: 'research-task' },
  ];
  const results = commands.filter(({ label }) => label.toLowerCase().includes(query.trim().toLowerCase()));
  const active = isHome
    ? /^(task\/|tasks|requests)/.test(section) ? 'tasks'
      : section === 'overview' || section === 'deliverables' || section === 'performance' ? section : 'my-workspace'
    : primaryNavigation.find(({ href }) => pathname === href || (href !== '/' && pathname.startsWith(href + '/')))?.key;
  const isOverview = isHome && section === 'overview';

  useEffect(() => {
    function syncSection() {
      const hash = window.location.hash.slice(1);
      if (hash === 'main-content') return;
      const known = ['requests', 'tasks', 'tasks/new', 'performance', 'admin', 'deliverables', ...workspaces.map((item) => item[2])];
      const next = known.includes(hash) || hash.startsWith('task/') ? hash : 'overview';
      setSection((current) => current === next ? current : next);
    }
    syncSection();
    window.addEventListener('hashchange', syncSection);
    return () => window.removeEventListener('hashchange', syncSection);
  }, [pathname]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [section]);

  function closeDialog() {
    dialog.current?.close();
    setView(null);
    opener.current?.focus();
  }

  function showView(key: View) {
    const hash = {
      requests: 'requests', 'new-task': 'tasks/new', 'research-task': 'task/' + researchTask,
    }[key as string] ?? workspaces.find(([, , workspace]) => workspace === key)?.[2];
    const destination = primaryNavigation.find((item) => item.key === key)?.href ?? aliases.get(key) ?? (hash ? '/#' + hash : undefined);
    if (destination) {
      closeDialog();
      if (hash && isHome) window.location.hash = hash;
      else if (key === 'overview' && isHome) window.location.hash = 'overview';
      else router.push(destination);
      return;
    }
    if (!view && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
    if (key === 'search') {
      setQuery('');
      setSelection(0);
    }
    if (key !== 'new-task' && key !== 'research-task' && key !== 'overview' && key !== 'performance' &&
        key !== 'my-workspace' && key !== 'tasks' && key !== 'knowledge') setView(key);
  }

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (dialog.current && !dialog.current.open && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
        setQuery('');
        setSelection(0);
        setView('search');
        search.current?.focus();
      }
    }
    document.addEventListener('keydown', handleShortcut);
    return () => document.removeEventListener('keydown', handleShortcut);
  }, []);

  useEffect(() => {
    if (!view || !dialog.current) return;
    if (!dialog.current.open) dialog.current.showModal();
    (view === 'search' ? search : close).current?.focus();
  }, [view]);

  let title: string | undefined;
  let content: ReactNode;
  const navigation = (drawer: boolean) => <nav className="primary" aria-label="Primary navigation">
    {primaryNavigation.map(({ key, icon, href, label }) => (
      <NavigationLink key={key} href={href} strategy={drawer ? 'intent' : 'viewport'} title={label} aria-label={label} aria-current={key === active ? 'page' : undefined} onClick={(event) => {
        if (drawer) closeDialog();
        if (isHome && key === 'overview' && section !== 'overview') {
          event.preventDefault();
          window.location.hash = 'overview';
        }
      }}>
        <Icon name={icon} /><span className={drawer ? undefined : 'nav-text'}>{label}</span>
      </NavigationLink>
    ))}
  </nav>;
  const settings = showSettings && <Link prefetch={false} className="settings-link" href="/settings" aria-label="Settings"
    aria-current={pathname === '/settings' ? 'page' : undefined} onClick={view === 'menu' ? closeDialog : undefined}>
    <Icon name="gear" /><span>Settings</span>
  </Link>;
  if (view === 'menu') {
    title = 'Menu';
    content = <>
      {isHome && <button className="menu-profile profile" onClick={() => showView('profile')}>
        <Image src="/assets/avatar.jpg" width={46} height={46} alt="" />
        <span><strong>Ayuk Nicholas</strong><small>Developer Intern</small></span>
        <span className="menu-online">Demo</span>
      </button>}
      {navigation(true)}
      {settings}
      {isHome && <nav className="workspaces" aria-label="Demo workspaces">
        <h3>Demo workspaces</h3>
        {workspaces.map(([symbol, label, key, color]) => (
          <button key={key} onClick={() => showView(key)}>
            <span className="nav-symbol" style={accent(color)}><Icon name={symbol} /></span>
            {label}<Icon name="chev" className="menu-chevron" />
          </button>
        ))}
      </nav>}
      <Link prefetch={false} className="settings-link" href="/knowledge#workspace-guide" onClick={closeDialog}>Help &amp; workspace guide</Link>
      <p className="menu-version">NEXOpsFlow v1.0.0</p>
    </>;
  } else if (view === 'search') {
    title = 'Command palette';
    content = <>
      <div className="command-input"><Icon name="search" /><input ref={search} type="search" aria-label="Search commands" placeholder="Type a command or search…" value={query}
        onChange={(event) => { setQuery(event.target.value); setSelection(0); }}
        onKeyDown={(event) => {
          if (!results.length) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const next = (selection + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
            setSelection(next);
            document.getElementById('command-' + next)?.scrollIntoView({ block: 'nearest' });
          }
          if (event.key === 'Enter') showView(results[selection].target);
        }} /><button className="command-escape" onClick={closeDialog}>Esc</button></div>
      <div className="command-results">
        {results.length ? results.map(({ group, icon, label, target }, index) => <div key={target}>
          {group !== results[index - 1]?.group && <h3>{group}</h3>}
          <button type="button" id={'command-' + index} className={index === selection ? 'command-selected' : undefined} onMouseEnter={() => setSelection(index)} onClick={() => showView(target)}><Icon name={icon} />{label}<small>{group === 'Routes' ? 'Go to' : 'Open'}</small></button>
        </div>) : <p className="key-muted">No commands match your search.</p>}
      </div>
      <p className="command-footer">↑↓ Navigate · Enter Open · Esc Close <kbd>Ctrl + K</kbd></p>
    </>;
  } else if (view === 'help') {
    title = 'Help';
    content = <>
      <p>Use Ctrl + K to find a workspace or dashboard section. Press Escape to close a dialog.</p>
      <p><Link prefetch={false} className="settings-link" href="/knowledge#workspace-guide" onClick={closeDialog}>Open workspace guide</Link></p>
    </>;
  } else if (view === 'workspaces') {
    title = 'Workspaces';
    content = <div className="search-results">
      {workspaces.map(([, label, key]) => <button key={key} onClick={() => showView(key)}>{label}</button>)}
    </div>;
  } else if (view) {
    [title, content] = detailContent[view] ?? [];
  }

  return (
    <>
      <a className="skip" href="#main-content">Skip to content</a>
      <div className={isOverview ? 'shell' : 'shell key-shell'}>
        <aside className="sidebar">
          <a className="brand" href="/" aria-label="NEXOpsFlow home · Simplify Work. Connect Teams. Accelerate Growth.">
            <img className="brand-icon" src="/assets/logo.svg" alt="" />
            <span><img className="wordmark" src="/assets/wordmark.svg" alt="NEXOpsFlow" /><small>Simplify Work. Connect Teams.<br />Accelerate Growth.</small></span>
          </a>
          {navigation(false)}
          {settings}
          {isHome && <nav className="workspaces" aria-label="Demo workspaces">
            <h2>Demo workspaces</h2>
            <div id="workspace-nav">
              {workspaces.map(([symbol, label, key, color]) => (
                <button key={key} title={label} aria-label={label} onClick={() => showView(key)}>
                  <span className="nav-symbol" style={accent(color)}><Icon name={symbol} /></span><span className="nav-text">{label}</span>
                </button>
              ))}
            </div>
          </nav>}
          {isHome && <div className="sidebar-promo">
            <Icon name="bolt" className="promo-icon" />
            <div><strong>Grow Smarter</strong><p>With AI-powered workflows<br />and real-time insights.</p><button className="outline" onClick={() => showView("features")}>Explore More <Icon name="arrow" /></button></div>
          </div>}
        </aside>

        <header className="topbar">
          <a className="mobile-brand" href="/" aria-label="NEXOpsFlow home">
            <img src="/assets/logo.svg" alt="" width="40" height="40" />
            <img src="/assets/wordmark.svg" alt="" width="112" height="20" />
          </a>
          <button className="search" onClick={() => showView("search")}><Icon name="search" /> Search anything… <kbd>Ctrl + K</kbd></button>
          <div className="top-actions">
            <ThemeToggle />
            <button className="system" onClick={() => showView("system")}><i></i> Dashboard Preview</button>
            {isHome ? <>
              <button className="notifications" onClick={() => showView("activity")} aria-label="Demo notifications, 3 items"><Icon name="bell" /><b className="count">3</b></button>
              <button className="profile" onClick={() => showView("profile")} aria-label="Ayuk Nicholas Developer Intern"><Image src="/assets/avatar.jpg" width={46} height={46} alt="" /><span><strong>Ayuk Nicholas</strong>{' '}<small>Developer Intern</small></span><Icon name="chev" /></button>
            </> : <Link prefetch={false} className="account-link" href="/sign-in" aria-label="Account"><Icon name="user" /></Link>}
          </div>
        </header>

        <main id="main-content" tabIndex={-1}>
          {!isHome ? children : isOverview ? <>
          <section className="hero" aria-labelledby="greeting">
            <div><h1 id="greeting"><span aria-hidden="true">✦</span> Good morning, Ayuk!</h1><p>Examtice demo workspace · Sample activity and metrics</p></div>
            <img className="orb" src="/assets/planet-orb.svg" alt="" />
            <button className="ai-status" onClick={() => showView("system")}><span className="status-icon"><Icon name="check" /></span><span><strong>NEXOpsFlow.ai</strong><small>AI Operations Hub preview</small></span><b>Demo</b></button>
          </section>
          <section className="stats" aria-label="Task summary" id="stats">
            {stats.map(([symbol, label, value, change, color, key, points]) => (
              <button key={key} className={`stat ${key}`} style={accent(color)} onClick={() => showView(key)}>
                <span className="stat-icon"><Icon name={symbol} /></span>
                <span className="stat-copy"><span className="stat-label">{label}</span><strong>{value}</strong> <small>{change}</small></span>
                <svg className="spark" aria-hidden="true" viewBox="0 0 100 46">
                  <polyline points={points} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            ))}
          </section>

          <div className="middle-grid">
            <section className="panel workspace-panel" id="workspace">
              <header className="panel-header">
                <span className="grid-icon" aria-hidden="true"></span><div><h2>My Workspace</h2><p>Your assigned workspace for today.</p></div>
                <button className="text-button" onClick={() => showView("workspaces")}>View All <Icon name="arrow" /></button>
              </header>
              <div className="workspace-content">
                <img src="/assets/workspace.svg" alt="" />
                <div className="workspace-details">
                  <span className="workspace-label"><Icon name="search" /> Research &amp; Intelligence</span>
                  <h3>Research SEO Trends<br />and Keywords</h3>
                  <p>Discover what students are searching for and find new opportunities.</p>
                  <div className="workspace-meta"><span><Icon name="list" /> 3 Tasks</span><span><Icon name="cal" /> Due: <time dateTime="2026-12-10">Dec 10, 2026</time></span></div>
                  <button className="primary-button" onClick={() => showView("research-task")}>Continue Workspace <Icon name="arrow" /></button>
                </div>
              </div>
            </section>

            <section className="panel workflow-panel" id="workflow">
              <header className="panel-header"><Icon name="pulse" className="heading-icon green" /><h2>Workflow Progress</h2><button className="text-button" onClick={() => showView("workflow")}><span><span className="desktop-detail-prefix">View </span>Details</span> <Icon name="arrow" /></button></header>
              <ol className="workflow-steps" id="steps">
                {stages.map((stage, index) => {
                  const state = index < 4 ? 'done' : index === 4 ? 'current' : 'upcoming';
                  const label = state === 'done' ? 'Complete' : state === 'current' ? 'In progress' : 'Upcoming';
                  return (
                    <li key={stage} className={state} aria-label={`${stage}, ${label}`} aria-current={state === 'current' ? 'step' : undefined}>
                      <span className="step-icon" aria-hidden="true">{state === 'upcoming' ? <i /> : <Icon name={state === 'done' ? 'check' : 'pulse'} />}</span>{stage}
                    </li>
                  );
                })}
              </ol>
              <div className="on-track"><span aria-hidden="true">★</span><p>On track! You're ahead of schedule.</p><span className="bars" aria-hidden="true"><i></i><i></i><i></i></span></div>
            </section>
          </div>

          <div className="bottom-grid">
            <section className="panel activity-panel">
              <header className="panel-header"><Icon name="clock" className="heading-icon" /><h2>Recent Activity</h2><button className="text-button" onClick={() => showView("activity")}>View All <Icon name="arrow" /></button></header>
              <Activity id="activity" />
            </section>
            <section className="panel performance-panel" id="performance">
              <header className="panel-header"><Icon name="perf" className="heading-icon" /><h2>Performance Snapshot</h2><select value={period} onChange={(event) => setPeriod(event.target.value === "7" ? 7 : 30)} id="period" aria-label="Performance date range"><option value="30">Last 30 Days</option><option value="7">Last 7 Days</option></select></header>
              <div className="performance-body">
                <svg id="performance-chart" viewBox="0 0 320 132" preserveAspectRatio="none" role="img" aria-label="Organic visits trend">
                  <defs>
                    <linearGradient id="area" x2="0" y2="1">
                      <stop stopColor="#2f7bff" stopOpacity=".46" />
                      <stop offset="1" stopColor="#2f7bff" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path id="chart-area" d={`M${coordinates} L318,132 L2,132 Z`} fill="url(#area)" />
                  <polyline id="chart-line" points={coordinates} fill="none" stroke="#22e8ff" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                  <g id="chart-points">
                    {points.filter((_, index) => index % 2).map(([x, y]) => (
                      <circle key={x} cx={x} cy={y} r="4" fill="#0a1129" stroke="#22e8ff" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                    ))}
                  </g>
                </svg>
                <dl id="metrics" aria-live="polite">
                  {[['eye', 'Organic Visits', metrics[0], metrics[1]], ['trend', 'CTR', metrics[2], metrics[3]]].map(([symbol, label, value, change]) => (
                    <div className="metric" key={label}>
                      <dt>{label}</dt>
                      <dd className="metric-value"><Icon name={symbol} /><span>{value}</span></dd>
                      <dd className="metric-change"><small>↑ {change}</small></dd>
                    </div>
                  ))}
                </dl>
              </div>
            </section>
            <section className="panel grow-panel">
              <picture><source media="(width < 768px)" srcSet="/assets/mobile-robot.svg" /><img src="/assets/robot-assistant.svg" alt="" /></picture>
              <h2>Let's Grow<br /> Together!</h2><p>Build, automate and<br /> scale your digital<br /> operations with NEXOpsFlow.</p><button className="primary-button" onClick={() => showView("features")}>Explore Features <Icon name="arrow" /></button>
            </section>
          </div>
          </> : section === 'requests' ? <RequestCentre /> : <DemoSection section={section} />}
        </main>

        <footer>
          <div><strong>NEXOpsFlow v1.0.0</strong><span>• &nbsp; Workspace preview</span></div>
          <div><button onClick={() => showView("help")}>Help</button><button onClick={() => showView("documentation")}>Documentation</button><button onClick={() => showView("support")}>Support</button><span className="production"><i></i> Development</span><small>Built by IRIS</small></div>
        </footer>
      </div>
      <nav className="bottom-nav" aria-label="Mobile shortcuts" hidden={isHome && section.startsWith('task/')}>
        {mobileNavigation.map(([symbol, label, target]) => (
          <button key={target} onClick={() => showView(target === 'workspace' ? 'workspaces' : target)} aria-current={(target === 'workspace' ? 'my-workspace' : target === 'workflow' ? 'tasks' : target) === active ? 'page' : undefined}>
            <span className="tab-icon"><Icon name={symbol} /></span>{label}
          </button>
        ))}
        <button onClick={() => showView('menu')} aria-haspopup="dialog" aria-controls="detail" aria-expanded={view === 'menu'} aria-current={section === 'admin' ? 'page' : undefined}>
          <span className="tab-icon"><Icon name="list" /></span>More
        </button>
      </nav>
      <dialog id="detail" className={view === 'menu' ? 'menu-drawer' : view === 'search' ? 'command-dialog' : undefined} ref={dialog} aria-labelledby="detail-title" onCancel={(event) => {
        event.preventDefault();
        closeDialog();
      }}>
        <div className="dialog-header">
          <h2 id="detail-title">{title}</h2>
          <button ref={close} type="button" className="close" aria-label="Close dialog" onClick={closeDialog}><Icon name="x" /></button>
        </div>
        <div id="detail-body">{content}</div>
      </dialog>
    </>
  );
}
