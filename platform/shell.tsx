'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Command, Menu, Plus, Search, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { modules, PRODUCT_NAME, type Module, type Workspace } from './catalog';
import type { Organization, Task } from './model';
import { icons } from './icons';

export function hrefFor(module: Module) {
  return module === 'overview' ? '/' : `/${module}`;
}

type Props = {
  active: Module;
  org: Organization;
  organizations: Organization[];
  changeOrganization: (id: string) => void;
  openWorkspace: (workspace: Workspace) => void;
  openTask: (task: Task) => void;
  newTask: () => void;
  connected: boolean;
  children: ReactNode;
};

export function Shell({ active, org, organizations, changeOrganization, openWorkspace, openTask, newTask, connected, children }: Props) {
  const router = useRouter();
  const command = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  function openCommand() {
    setQuery('');
    if (!command.current?.open) command.current?.showModal();
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openCommand();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  const answers = [
    ...modules.map(([id, name]) => ({ name, group: 'Page', action: () => router.push(hrefFor(id)) })),
    { name: 'Create task', group: 'Action', action: newTask },
    { name: 'Examtice SEO case study', group: 'Reference', action: () => router.push('/case-study') },
    ...org.workspaces.map((workspace) => ({ name: workspace.name, group: 'Workspace', action: () => openWorkspace(workspace) })),
    ...org.tasks.map((task) => ({ name: task.title, group: 'Task', action: () => openTask(task) })),
  ].filter(({ name, group }) => `${name} ${group}`.toLowerCase().includes(query.trim().toLowerCase()));
  function run(action: () => void) {
    command.current?.close();
    action();
  }

  return (
    <div className="ops">
      <a className="ops-skip" href="#ops-content">Skip to workspace</a>
      {menuOpen && <button aria-label="Close navigation" className="ops-scrim" onClick={() => setMenuOpen(false)} />}
      <aside className={`ops-side ${menuOpen ? 'ops-side-open' : ''}`}>
        <Link className="ops-brand" href="/" onClick={() => setMenuOpen(false)}>
          <span className="ops-mark" aria-hidden="true"><i /><i /><i /></span>
          <strong>{PRODUCT_NAME}</strong>
        </Link>
        <label className="ops-org">
          <span className="ops-avatar">{org.name.slice(0, 1).toUpperCase()}</span>
          <span className="ops-org-label"><small>Organization</small>
            <select aria-label="Active organization" value={org.id} onChange={(event) => changeOrganization(event.target.value)}>
              {organizations.length ? organizations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>) : <option value="">No organization</option>}
            </select>
          </span>
        </label>
        <nav aria-label="Platform navigation">
          <p>Operations</p>
          {modules.slice(0, 8).map(([id, name]) => {
            const Icon = icons[id];
            return <Link key={id} href={hrefFor(id)} aria-current={active === id ? 'page' : undefined} onClick={() => setMenuOpen(false)}><Icon />{name}</Link>;
          })}
          <p>Organization</p>
          {modules.slice(8).map(([id, name]) => {
            const Icon = icons[id];
            return <Link key={id} href={hrefFor(id)} aria-current={active === id ? 'page' : undefined} onClick={() => setMenuOpen(false)}><Icon />{name}</Link>;
          })}
        </nav>
        <div className="ops-side-footer">
          <Link href="/case-study">Examtice case study <ArrowUpRight /></Link>
          <small><i /> {connected ? 'Shared workspace' : 'Browser workspace'}</small>
        </div>
      </aside>
      <div className="ops-body">
        <header className="ops-top">
          <div className="ops-crumb">
            <button className="ops-icon ops-mobile" type="button" aria-expanded={menuOpen} aria-label="Toggle navigation" onClick={() => setMenuOpen(!menuOpen)}><Menu /></button>
            <span>{org.name}</span><span aria-hidden="true">/</span><strong>{modules.find(([id]) => id === active)?.[1]}</strong>
          </div>
          <div className="ops-top-actions">
            <button className="ops-search" aria-label="Search or jump to" onClick={openCommand}><Search /><span>Search or jump to</span><kbd><Command /> K</kbd></button>
            <button className="ops-button ops-primary" onClick={newTask}><Plus /> <span>New task</span></button>
          </div>
        </header>
        <main id="ops-content" className="ops-content">{children}</main>
        <footer className="ops-footer"><span>{PRODUCT_NAME}</span><span>IRIS Tech and Media LTD</span></footer>
      </div>
      <dialog className="ops-command" ref={command} aria-label="Command palette">
        <form onSubmit={(event) => { event.preventDefault(); if (answers[0]) run(answers[0].action); }}>
          <div className="ops-command-search"><Search /><input aria-label="Search pages, tasks and actions" value={query} autoFocus onChange={(event) => setQuery(event.target.value)} placeholder="Search pages, tasks and actions…" /><button type="button" className="ops-icon" aria-label="Close" onClick={() => command.current?.close()}><X /></button></div>
          <div className="ops-command-results">
            {answers.length ? answers.map(({ name, group, action }, index) =>
              <button type="button" key={`${group}-${index}`} onClick={() => run(action)}>{name}<small>{group}</small></button>) : <p>No matching results.</p>}
          </div>
        </form>
      </dialog>
    </div>
  );
}
