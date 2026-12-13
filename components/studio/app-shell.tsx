'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { navigate, useHash, useRoute } from '@/components/studio/lib/route';
import { StoreProvider, useStore } from '@/components/studio/lib/store';
import { brand, navigation } from '@/components/studio/lib/workspace-data';
import type { TaskList } from './lib/task-types';
import type { NavKey } from '@/components/studio/lib/workspace-data';
import { CommandPalette } from './command-palette';
import type { Command } from './command-palette';
import { Onboarding } from './onboarding';
import { ThemeToggle } from './theme-toggle';
import { SettingsView } from './views/settings-view';
import { Toaster } from './toaster';
import { Banner } from './ui';
import { OverviewView } from './views/overview-view';
import { WorkspaceView } from './views/workspace-view';
import { TasksView } from './views/tasks-view';
import { TaskDetail } from './views/task-detail';
import { DeliverablesView } from './views/deliverables-view';
import { PerformanceView } from './views/performance-view';
import { KnowledgeView } from './views/knowledge-view';

function NavLink({ href, icon, label, active, onNavigate, title }: { href: string; icon: string; label: string; active: boolean; onNavigate?: () => void; title?: string }) {
  return (
    <a className="nav-item" aria-label={label} href={href} aria-current={active ? 'page' : undefined} onClick={onNavigate} title={title || label}>
      <md-ripple />
      <md-focus-ring />
      <md-icon aria-hidden="true">{icon}</md-icon>
      <span className="md-typescale-label-large">{label}</span>
    </a>
  );
}

type Access = { admin: boolean; settings: boolean; signedIn: boolean; reviews?: boolean; initial?: TaskList | null };

function Shell({ access }: { access: Access }) {
  const route = useRoute();
  const hash = useHash();
  const { ready, progress, updateProgress, canAdminister, notify, assignedWorkspace, accessibleWorkspaces, tasks } = useStore();
  const [compact, setCompact] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const tourChecked = useRef(false);
  const main = useRef<HTMLElement>(null);

  const active: NavKey = route.name === 'task' ? 'tasks' : route.name;
  const label = active === 'settings' ? 'Settings' : navigation.find((item) => item.key === active)?.label ?? 'Overview';

  useEffect(() => {
    document.title = label + ' | ' + brand.name;
    window.scrollTo(0, 0);
    setDrawerOpen(false);
  }, [hash, label]);

  useEffect(() => {
    if (!ready || tourChecked.current) return;
    tourChecked.current = true;
    if (!progress.tourDone) setTourOpen(true);
  }, [ready, progress.tourDone]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
      }
      if (event.key === 'Escape') setDrawerOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const finishTour = useCallback(() => {
    setTourOpen(false);
    updateProgress({ tourDone: true });
  }, [updateProgress]);

  const commands = useMemo<Command[]>(() => {
    const go = (hashValue: string) => () => navigate(hashValue);
    const list: Command[] = [
      { group: 'Actions', icon: 'add_task', label: 'Start a new request', hint: 'Open', run: go('requests') },
      { group: 'Actions', icon: 'playlist_add', label: 'Create a task', hint: 'Open', run: go('tasks/new') },
      { group: 'Actions', icon: 'tour', label: 'Take the guided tour', hint: 'Open', run: () => setTourOpen(true) },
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
  }, [canAdminister, access.admin, accessibleWorkspaces, tasks]);

  let view: ReactNode;
  if (!ready) {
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
  else if (route.name === 'knowledge') view = <KnowledgeView onTour={() => setTourOpen(true)} />;
  else if (route.name === 'settings' && access.signedIn) view = <a href={access.admin ? '/admin' : '/settings'}>Open administration</a>;
  else if (route.name === 'settings') view = <SettingsView onTour={() => setTourOpen(true)} />;
  else view = <OverviewView onTour={() => setTourOpen(true)} />;

  const bottomItems = navigation.filter((item) => ['overview', 'workspace', 'tasks', 'deliverables'].includes(item.key));
  const closeDrawer = () => setDrawerOpen(false);

  return (
    <div className="app" data-compact={compact} data-drawer={drawerOpen ? 'open' : 'closed'}>
      <button
        type="button"
        className="skip-link md-typescale-label-large"
        onClick={() => {
          main.current?.focus();
        }}
      >
        Skip to content
      </button>

      <aside className="drawer" id="drawer" aria-label="Main navigation">
        <a className="brand" href="#overview" onClick={closeDrawer} aria-label={brand.name + ' home'}>
          <img src="/assets/logo.svg" alt="" width="40" height="40" />
          <span>
            <span className="md-typescale-title-large brand-name">{brand.name}</span>
            <span className="md-typescale-label-medium brand-tagline">{brand.tagline}</span>
          </span>
        </a>
        <nav aria-label="Primary">
          <ul className="nav-list">
            {navigation.map((item) => (
              <li key={item.key}>
                <NavLink href={item.href} icon={item.icon} label={item.label} title={item.purpose} active={active === item.key} onNavigate={closeDrawer} />
              </li>
            ))}
            {access.signedIn && <li><NavLink href="/workspace" icon="domain" label="Workspaces and websites" active={false} onNavigate={closeDrawer} /></li>}
            {access.reviews && <li><NavLink href="/seo-review" icon="fact_check" label="Examtice review" active={false} onNavigate={closeDrawer} /></li>}
            <li><NavLink href="#settings" icon="settings" label="Settings" active={active === 'settings'} onNavigate={closeDrawer} /></li>
          </ul>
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
        <md-icon-button className="menu-button" onclick={() => setDrawerOpen(true)} aria-label="Open navigation menu" aria-expanded={drawerOpen} aria-controls="drawer">
          <md-icon>menu</md-icon>
        </md-icon-button>
        <span className="md-typescale-title-large app-bar-title">{label}</span>
        <button type="button" className="search-pill" onClick={() => setSearchOpen(true)} aria-label="Search pages and actions">
          <md-ripple />
          <md-focus-ring />
          <md-icon aria-hidden="true">search</md-icon>
          <span className="md-typescale-body-large search-text">Search or jump to…</span>
          <kbd className="md-typescale-label-medium">Ctrl K</kbd>
        </button>
        <div className="app-bar-actions">
          <md-icon-button className="search-icon" onclick={() => setSearchOpen(true)} aria-label="Search pages and actions">
            <md-icon>search</md-icon>
          </md-icon-button>
          <md-icon-button onclick={() => navigate('knowledge')} aria-label="Help and guides">
            <md-icon>help</md-icon>
          </md-icon-button>
          <ThemeToggle />
          {access.admin && <a className="session-link" href="/admin">Admin</a>}
          {access.signedIn ? <form action="/api/v1/session" method="post">
            <button className="session-link" name="action" value="sign-out">Sign out</button>
          </form> : <a className="session-link" href="/sign-in">Sign in</a>}
          <span className="account">
            <button type="button" id="account-button" className="avatar-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Account menu" aria-haspopup="menu" aria-expanded={menuOpen}>
              <md-ripple />
              <md-focus-ring />
              <md-icon aria-hidden="true">account_circle</md-icon>
            </button>
            <md-menu anchor="account-button" open={menuOpen} onclosed={() => setMenuOpen(false)} positioning="popover">
              <div className="account-summary">
                <p className="md-typescale-title-small">{access.signedIn ? 'Your account' : 'Guest'}</p>
                <p className="md-typescale-body-small">{access.admin ? 'Super Admin' : access.settings ? 'Organization admin' : 'NEXOpsFlow'}</p>
              </div>
              <md-divider />
              <md-menu-item onclick={() => setTourOpen(true)}>
                <md-icon slot="start">tour</md-icon>
                <div slot="headline">Take the guided tour</div>
              </md-menu-item>
              <md-menu-item onclick={() => navigate('knowledge')}>
                <md-icon slot="start">menu_book</md-icon>
                <div slot="headline">Knowledge Centre</div>
              </md-menu-item>
              {canAdminister && (
                <md-menu-item onclick={() => location.assign(access.admin ? '/admin' : '/settings')}>
                  <md-icon slot="start">settings</md-icon>
                  <div slot="headline">Administration</div>
                </md-menu-item>
              )}
              {!access.signedIn && <md-menu-item href="/sign-up">
                <md-icon slot="start">person_add</md-icon>
                <div slot="headline">Create account</div>
              </md-menu-item>}
              {!access.signedIn && <md-menu-item href="/sign-in">
                <md-icon slot="start">login</md-icon>
                <div slot="headline">Workspace sign-in</div>
              </md-menu-item>}
            </md-menu>
          </span>
        </div>
      </header>

      <main id="main-content" ref={main} tabIndex={-1} className="main">
        <div className="main-inner">
          {route.name === 'task' && <nav className="crumb" aria-label="Breadcrumb"><a href="#tasks">Tasks & Workflow</a> / Task details</nav>}
          {ready && !(route.name === 'tasks' && route.tab === 'requests') && (
            <div className="shell-banner">
              <Banner icon="info">
                {access.signedIn ? (access.initial ? 'Organization tasks · latest 200.' : 'Tasks unavailable. Check organization access and refresh.') : 'Sample workspace · changes stay on this device.'}{' '}
                <a href={access.signedIn ? '/workspace' : '/sign-in'}>{access.signedIn ? 'Open live workspace' : 'Sign in'}</a>
                {' · '}<a href="#requests">Request Centre</a>
              </Banner>
            </div>
          )}
          {view}
        </div>
      </main>

      <nav className="bottom-bar" aria-label="Primary">
        {bottomItems.map((item) => (
          <NavLink key={item.key} href={item.href} icon={item.icon} label={item.key === 'workspace' ? 'Workspace' : item.key === 'tasks' ? 'Tasks' : item.label} active={active === item.key} />
        ))}
        <button type="button" className="nav-item" onClick={() => setDrawerOpen(true)} aria-label="More sections">
          <md-ripple />
          <md-focus-ring />
          <md-icon aria-hidden="true">more_horiz</md-icon>
          <span className="md-typescale-label-large">More</span>
        </button>
      </nav>

      <CommandPalette open={searchOpen} commands={commands} onClose={() => setSearchOpen(false)} />
      <Onboarding
        open={tourOpen}
        onClose={finishTour}
        onFinish={() => {
          finishTour();
          notify('You are all set. Start with a request or open My Workspace.');
        }}
      />
      <Toaster />
    </div>
  );
}

export function AppShell(access: Access) {
  return (
    <StoreProvider admin={access.settings} initial={access.initial}>
      <Shell access={access} />
    </StoreProvider>
  );
}
