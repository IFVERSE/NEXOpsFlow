'use client';

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { navigate, useHash, useRoute } from '@/components/studio/lib/route';
import { StoreProvider, useStore } from '@/components/studio/lib/store';
import { brand, navigation } from '@/components/studio/lib/workspace-data';
import type { TaskList } from './lib/task-types';
import type { NavKey } from '@/components/studio/lib/workspace-data';
import type { Command } from './command-palette';
import { ThemeToggle } from './theme-toggle';
import { Toaster } from './toaster';
import { Banner, PageHeader } from './ui';
import { MaterialWebLoader } from './material-web-loader';
import { loadMaterialDialog, loadMaterialMenu, loadMaterialOverview, loadMaterialTasks, loadMaterialTaskDetail, loadMaterialTour, loadMaterialWorkspace, loadMaterialTabs } from './material-web-loader';

const ViewLoading = () => <div className="loading" role="status"><md-circular-progress indeterminate aria-label="Loading workspace area" /></div>;
const KnowledgeLoading = () => (
  <div className="stack knowledge-loading" role="status" aria-busy="true" aria-label="Loading Knowledge Centre">
    <PageHeader title="Knowledge Centre" subtitle="Short guides for getting work done. No technical knowledge needed." />
    <section className="card knowledge-loading-card" aria-hidden="true">
      <div className="skeleton knowledge-loading-heading" />
      <div className="skeleton knowledge-loading-copy" />
      <div className="knowledge-loading-flow">
        {Array.from({ length: 6 }, (_, index) => <div className="skeleton" key={index} />)}
      </div>
    </section>
    <div className="skeleton knowledge-loading-guide" aria-hidden="true" />
    <div className="skeleton knowledge-loading-guide" aria-hidden="true" />
  </div>
);
// Keep route bundles dormant until their route is selected.
const CommandPalette = lazy(() => import('./command-palette').then((module) => ({ default: module.CommandPalette })));
const Onboarding = lazy(() => import('./onboarding').then((module) => ({ default: module.Onboarding })));
const SettingsView = lazy(() => import('./views/settings-view').then((module) => ({ default: module.SettingsView })));
const OverviewView = lazy(() => import('./views/overview-view').then((module) => ({ default: module.OverviewView })));
const WorkspaceView = lazy(() => import('./views/workspace-view').then((module) => ({ default: module.WorkspaceView })));
const TasksView = lazy(() => import('./views/tasks-view').then((module) => ({ default: module.TasksView })));
const TaskDetail = lazy(() => import('./views/task-detail').then((module) => ({ default: module.TaskDetail })));
const DeliverablesView = lazy(() => import('./views/deliverables-view').then((module) => ({ default: module.DeliverablesView })));
const PerformanceView = lazy(() => import('./views/performance-view').then((module) => ({ default: module.PerformanceView })));
const KnowledgeView = lazy(() => import('./views/knowledge-view').then((module) => ({ default: module.KnowledgeView })));

function NavLink({ href, icon, label, active, onNavigate, onPrefetch, title }: { href: string; icon: string; label: string; active: boolean; onNavigate?: () => void; onPrefetch?: () => void; title?: string }) {
  return (
    <a className="nav-item" aria-label={label} aria-description={title} href={href} aria-current={active ? 'page' : undefined} onClick={onNavigate} onMouseEnter={onPrefetch} onFocus={onPrefetch} title={label}>
      <md-ripple />
      <md-focus-ring />
      <md-icon aria-hidden="true">{icon}</md-icon>
      <span className="md-typescale-label-large">{label}</span>
    </a>
  );
}

type Access = { admin: boolean; settings: boolean; signedIn: boolean; reviews?: boolean; initial?: TaskList | null; profileName?: string; setupHref?: string };

function Shell({ access }: { access: Access }) {
  const route = useRoute();
  const hash = useHash();
  const { ready, progress, updateProgress, canAdminister, notify, assignedWorkspace, accessibleWorkspaces, tasks } = useStore();
  const [compact, setCompact] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerClosing, setDrawerClosing] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const tourChecked = useRef(false);
  const main = useRef<HTMLElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const drawerTrigger = useRef<HTMLElement | null>(null);
  const drawerWasOpen = useRef(false);
  const drawerOpenRef = useRef(false);
  const drawerClosingTimer = useRef<number | null>(null);

  const openSearch = useCallback(() => {
    void loadMaterialDialog().then(() => setSearchOpen(true));
  }, []);
  const startTour = useCallback(() => {
    void loadMaterialTour().then(() => setTourOpen(true));
  }, []);

  const closeDrawer = useCallback(() => {
    if (!drawerOpenRef.current) return;
    drawerOpenRef.current = false;
    setDrawerOpen(false);
    setDrawerClosing(true);
    if (drawerClosingTimer.current !== null) window.clearTimeout(drawerClosingTimer.current);
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 250;
    drawerClosingTimer.current = window.setTimeout(() => {
      setDrawerClosing(false);
      drawerClosingTimer.current = null;
    }, delay);
  }, []);

  const openDrawer = useCallback((trigger: HTMLElement) => {
    if (drawerClosingTimer.current !== null) window.clearTimeout(drawerClosingTimer.current);
    drawerClosingTimer.current = null;
    drawerOpenRef.current = true;
    setDrawerClosing(false);
    drawerTrigger.current = trigger;
    setDrawerOpen(true);
  }, []);

  const active: NavKey = route?.name === 'task' ? 'tasks' : route?.name === 'tasks' && route.tab === 'requests' ? 'requests' : route?.name ?? 'overview';
  const label = active === 'settings' ? 'Settings' : navigation.find((item) => item.key === active)?.label ?? 'Overview';

  useEffect(() => {
    if (!route) return;
    if (route.name === 'overview') void loadMaterialOverview();
    else if (route.name === 'workspace') void loadMaterialWorkspace();
    else if (route.name === 'tasks' && route.tab !== 'requests') void loadMaterialTasks();
    else if (route.name === 'task') void loadMaterialTaskDetail();
    else if (route.name === 'deliverables') void loadMaterialTabs();
  }, [route?.name, route?.name === 'tasks' ? route.tab : undefined]);

  useEffect(() => {
    return () => {
      if (drawerClosingTimer.current !== null) window.clearTimeout(drawerClosingTimer.current);
    };
  }, []);

  useEffect(() => {
    document.title = label + ' | ' + brand.name;
    window.scrollTo(0, 0);
    closeDrawer();
  }, [hash, label, closeDrawer]);

  useEffect(() => {
    if (!ready || tourChecked.current) return;
    tourChecked.current = true;
    if (!progress.tourDone) startTour();
  }, [ready, progress.tourDone, startTour]);

  useEffect(() => {
    if (drawerOpen) {
      drawerWasOpen.current = true;
      const frame = window.requestAnimationFrame(() => drawerRef.current?.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus());
      return () => window.cancelAnimationFrame(frame);
    }
    if (drawerWasOpen.current) {
      drawerWasOpen.current = false;
      drawerTrigger.current?.focus();
    }
  }, [drawerOpen]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openSearch();
      }
      if (event.key === 'Escape') closeDrawer();
      if (event.key === 'Tab' && drawerOpen && drawerRef.current) {
        const focusable = Array.from(drawerRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'))
          .filter((element) => element.offsetParent !== null);
        const first = focusable[0];
        const last = focusable.at(-1);
        if (!drawerRef.current.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first)?.focus(); }
        else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }
    function keepFocusInside(event: FocusEvent) {
      if (drawerOpen && drawerRef.current && !drawerRef.current.contains(event.target as Node)) {
        drawerRef.current.querySelector<HTMLElement>('a[href], button:not([disabled])')?.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', keepFocusInside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', keepFocusInside);
    };
  }, [closeDrawer, drawerOpen, openSearch]);

  const finishTour = useCallback(() => {
    setTourOpen(false);
    updateProgress({ tourDone: true });
  }, [updateProgress]);

  const commands = useMemo<Command[]>(() => {
    const go = (hashValue: string) => () => navigate(hashValue);
    const list: Command[] = [
      { group: 'Actions', icon: 'add_task', label: 'Start a new request', hint: 'Open', run: go('requests') },
      { group: 'Actions', icon: 'playlist_add', label: 'Create a task', hint: 'Open', run: go('tasks/new') },
      { group: 'Actions', icon: 'tour', label: 'Take the guided tour', hint: 'Open', run: startTour },
      ...navigation.map((item) => ({ group: 'Pages', icon: item.icon, label: item.label, hint: 'Go to', run: go(item.key) })),
      { group: 'Pages', icon: 'settings', label: 'Settings', hint: 'Preferences', run: go('settings') },
      ...accessibleWorkspaces.map(item => ({ group: 'Workspaces', icon: item.icon, label: item.name, hint: 'Open', run: go('workspace/' + item.key) })),
      ...accessibleWorkspaces.flatMap(item => item.tools.filter(tool => tool.available && tool.href).map(tool => ({
        group: 'Tools', icon: tool.icon, label: tool.title, hint: item.short, run: go(tool.href!.slice(1)),
      }))),
      ...tasks.map(task => ({ group: 'Tasks', icon: 'task_alt', label: task.title, hint: task.status, run: go('task/' + task.id) })),
    ];
    if (canAdminister) list.push({ group: 'Pages', icon: 'settings', label: 'Administration', hint: 'Go to', run: () => location.assign(access.admin ? '/admin' : '/settings') });
    return list;
  }, [canAdminister, access.admin, accessibleWorkspaces, tasks, startTour]);

  let view: ReactNode;
  if (!route || !ready) {
    view = (
      <div className="loading" role="status">
        <md-circular-progress indeterminate aria-label="Loading your workspace" />
        <p className="md-typescale-body-medium">Loading your workspace…</p>
      </div>
    );
  } else if (route.name === 'workspace') view = <WorkspaceView key={route.key ?? assignedWorkspace.key} workspaceKey={route.key} />;
  else if (route.name === 'tasks') view = <TasksView key={route.tab + String(route.create)} tab={route.tab} create={route.create} />;
  else if (route.name === 'task') view = <TaskDetail key={route.id} id={route.id} />;
  else if (route.name === 'deliverables') view = <DeliverablesView reviews={access.reviews} />;
  else if (route.name === 'performance') view = <PerformanceView />;
  else if (route.name === 'knowledge') view = <KnowledgeView onTour={startTour} />;
  else if (route.name === 'settings' && access.signedIn) view = <a href={access.admin ? '/admin' : '/settings'}>Open administration</a>;
  else if (route.name === 'settings') view = <SettingsView onTour={startTour} />;
  else view = <OverviewView onTour={startTour} />;

  const renderedView = !route || !ready
    ? view
    : <Suspense fallback={route.name === 'knowledge' ? <KnowledgeLoading /> : <ViewLoading />}>{view}</Suspense>;
  const bottomItems = navigation.filter((item) => ['overview', 'workspace', 'requests', 'deliverables'].includes(item.key));
  return (
    <div className="app" data-compact={compact} data-drawer={drawerOpen ? 'open' : drawerClosing ? 'closing' : 'closed'}>
      <a
        className="skip-link md-typescale-label-large"
        href="#main-content"
        onClick={() => main.current?.focus()}
      >
        Skip to content
      </a>

      <aside ref={drawerRef} className="drawer" id="drawer" role={drawerOpen ? 'dialog' : undefined} aria-modal={drawerOpen || undefined}
        aria-label={drawerOpen ? 'Menu' : 'Main navigation'} inert={!drawerOpen && drawerClosing ? true : undefined}>
        <a className="brand" href="#overview" onClick={closeDrawer}>
          <img src="/assets/logo.svg" alt="" width="40" height="40" />
          <span>
            <span className="md-typescale-title-large brand-name">{brand.name}</span>
            <span className="md-typescale-label-medium brand-tagline">{brand.tagline}</span>
          </span>
        </a>
        <nav aria-label="Primary navigation">
          <p className="md-typescale-label-medium drawer-label drawer-section-label">Workspace</p>
          <ul className="nav-list">
            {navigation.slice(0, 5).map((item) => (
              <li key={item.key}>
                <NavLink href={item.href} icon={item.icon} label={item.label} title={item.purpose} active={active === item.key} onNavigate={closeDrawer} onPrefetch={item.key === 'knowledge' ? () => { void import('./views/knowledge-view'); } : undefined} />
              </li>
            ))}
          </ul>
          <p className="md-typescale-label-medium drawer-label drawer-section-label">Intelligence</p>
          <ul className="nav-list">
            {navigation.slice(5).map((item) => (
              <li key={item.key}>
                <NavLink href={item.href} icon={item.icon} label={item.label} title={item.purpose} active={active === item.key} onNavigate={closeDrawer} onPrefetch={item.key === 'knowledge' ? () => { void import('./views/knowledge-view'); } : undefined} />
              </li>
            ))}
          </ul>
        </nav>
        {(access.signedIn || access.reviews) && <nav aria-label="Operations">
          <p className="md-typescale-label-medium drawer-label drawer-section-label">Operations</p>
          <ul className="nav-list">
            {access.signedIn && <li><NavLink href="/workspace" icon="domain" label="Workspaces and websites" active={false} onNavigate={closeDrawer} /></li>}
            {access.reviews && <li><NavLink href="/seo-review" icon="fact_check" label="Examtice review" active={false} onNavigate={closeDrawer} /></li>}
          </ul>
        </nav>}
        <nav aria-label="Preferences">
          <ul className="nav-list"><li><NavLink href="#settings" icon="settings" label="Settings" active={active === 'settings'} onNavigate={closeDrawer} /></li></ul>
        </nav>
        {canAdminister && (
          <nav aria-label="Administration" className="drawer-admin">
            <md-divider />
            <p className="md-typescale-label-large drawer-label">Administration</p>
            <NavLink href={access.admin ? '/admin' : '/settings'} icon="settings" label="Administration" active={false} onNavigate={closeDrawer} title="Organization, members and integrations" />
          </nav>
        )}
        <p className="md-typescale-label-small drawer-foot">{access.signedIn ? 'Organization tasks' : 'Demo tasks · stored on this device'}</p>
      </aside>
      <div className="scrim" onClick={closeDrawer} aria-hidden="true" />

      <header className="app-bar">
        <button type="button" className="rail-toggle" aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-controls="drawer" aria-expanded={!compact} onClick={() => setCompact(!compact)}>
          <md-icon aria-hidden="true">{compact ? 'left_panel_open' : 'left_panel_close'}</md-icon>
        </button>
        <button type="button" className="menu-button" onClick={(event) => openDrawer(event.currentTarget)} aria-label="Open navigation menu" aria-expanded={drawerOpen} aria-controls="drawer">
          <md-icon aria-hidden="true">menu</md-icon>
        </button>
        <span className="md-typescale-title-large app-bar-title">{label}</span>
        <button type="button" className="search-pill" onClick={openSearch} aria-label="Search or jump to… Ctrl K">
          <md-ripple />
          <md-focus-ring />
          <md-icon aria-hidden="true">search</md-icon>
          <span className="md-typescale-body-large search-text">Search or jump to…</span>
          <kbd className="md-typescale-label-medium">Ctrl K</kbd>
        </button>
        <div className="app-bar-actions">
          <button type="button" className="search-icon" onClick={openSearch} aria-label="Search pages and actions">
            <md-icon aria-hidden="true">search</md-icon>
          </button>
          <md-icon-button onclick={() => navigate('knowledge')} aria-label="Help and guides">
            <md-icon aria-hidden="true">help</md-icon>
          </md-icon-button>
          <ThemeToggle />
          {access.admin && <a className="session-link" href="/admin">Admin</a>}
          {access.signedIn ? <form action="/api/v1/session" method="post">
            <button className="session-link" name="action" value="sign-out">Sign out</button>
          </form> : <a className="session-link" href="/sign-in">Sign in</a>}
          <span className="account">
            <button type="button" id="account-button" className="avatar-button" onClick={() => {
              if (menuOpen) setMenuOpen(false);
              else void loadMaterialMenu().then(() => setMenuOpen(true));
            }} aria-label="Account menu" aria-haspopup="menu" aria-expanded={menuOpen}>
              <md-ripple />
              <md-focus-ring />
              <span className="account-initials" aria-hidden="true">{access.profileName ? access.profileName.trim().slice(0, 1).toUpperCase() : access.signedIn ? 'U' : 'G'}</span>
            </button>
            <md-menu anchor="account-button" open={menuOpen} onclosed={() => setMenuOpen(false)} positioning="popover">
              <div className="account-summary">
                <p className="md-typescale-title-small">{access.profileName ?? (access.signedIn ? 'Your account' : 'Guest')}</p>
                <p className="md-typescale-body-small">{access.admin ? 'Super Admin' : access.settings ? 'Organization admin' : 'NEXOpsFlow'}</p>
              </div>
              <md-divider />
              <md-menu-item onclick={startTour}>
                <md-icon slot="start" aria-hidden="true">tour</md-icon>
                <div slot="headline">Take the guided tour</div>
              </md-menu-item>
              <md-menu-item onclick={() => navigate('knowledge')}>
                <md-icon slot="start" aria-hidden="true">menu_book</md-icon>
                <div slot="headline">Knowledge Centre</div>
              </md-menu-item>
              {canAdminister && (
                <md-menu-item onclick={() => location.assign(access.admin ? '/admin' : '/settings')}>
                  <md-icon slot="start" aria-hidden="true">settings</md-icon>
                  <div slot="headline">Administration</div>
                </md-menu-item>
              )}
              {!access.signedIn && <md-menu-item href="/sign-up">
                <md-icon slot="start" aria-hidden="true">person_add</md-icon>
                <div slot="headline">Create account</div>
              </md-menu-item>}
              {!access.signedIn && <md-menu-item href="/sign-in">
                <md-icon slot="start" aria-hidden="true">login</md-icon>
                <div slot="headline">Workspace sign-in</div>
              </md-menu-item>}
            </md-menu>
          </span>
        </div>
      </header>

      <main id="main-content" ref={main} tabIndex={-1} className="main">
        <div className="main-inner">
          {route?.name === 'task' && <nav className="crumb" aria-label="Breadcrumb"><a href="#tasks">Tasks & Workflow</a> / Task details</nav>}
          {ready && route && !(route.name === 'tasks' && route.tab === 'requests') && (
            <div className="shell-banner">
              <Banner icon="info">
                {access.signedIn ? access.setupHref ? 'Finish setting up your account to open live workspace tools.' : (access.initial ? 'Organization tasks · latest 200.' : 'Tasks unavailable. Check organization access and refresh.') : 'Sample workspace · changes stay on this device.'}{' '}
                <a href={access.signedIn ? access.setupHref ?? '/workspace' : '/sign-in'}>{access.signedIn ? access.setupHref ? 'Set up workspace' : 'Open live workspace' : 'Sign in'}</a>
                {' · '}<a href="#requests">Request Centre</a>
              </Banner>
            </div>
          )}
          {renderedView}
        </div>
      </main>

      <nav className="bottom-bar" aria-label="Primary navigation">
        {bottomItems.map((item) => (
          <NavLink key={item.key} href={item.href} icon={item.icon} label={item.key === 'workspace' ? 'Workspace' : item.key === 'tasks' ? 'Tasks' : item.label} active={active === item.key} />
        ))}
        <button type="button" className="nav-item" onClick={(event) => openDrawer(event.currentTarget)} aria-label="More">
          <md-ripple />
          <md-focus-ring />
          <md-icon aria-hidden="true">more_horiz</md-icon>
          <span className="md-typescale-label-large">More</span>
        </button>
      </nav>

      {searchOpen && <Suspense fallback={null}><CommandPalette open commands={commands} onClose={() => setSearchOpen(false)} /></Suspense>}
      {tourOpen && <Suspense fallback={null}><Onboarding
        open={tourOpen}
        onClose={finishTour}
        onFinish={() => {
          finishTour();
          notify('You are all set. Start with a request or open My Workspace.');
        }}
      /></Suspense>}
      <Toaster />
    </div>
  );
}

export function AppShell(access: Access) {
  return (
    <StoreProvider admin={access.settings} initial={access.initial}>
      <MaterialWebLoader />
      <Shell access={access} />
    </StoreProvider>
  );
}
