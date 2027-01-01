'use client';

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { workspaces } from './workspace-data';

export type Route =
  | { name: 'overview' }
  | { name: 'workspace'; key?: string }
  | { name: 'tasks'; tab: 'tasks' | 'requests'; create?: boolean }
  | { name: 'task'; id: string }
  | { name: 'deliverables' }
  | { name: 'performance' }
  | { name: 'knowledge' }
  | { name: 'settings' };

export function parseHash(hash: string): Route {
  let value: string;
  try {
    value = decodeURIComponent(hash.replace(/^#/, ''));
  } catch {
    return { name: 'overview' };
  }
  if (value === 'workspace' || value === 'workspaces') return { name: 'workspace' };
  if (value.startsWith('workspace/')) return { name: 'workspace', key: value.slice(10) };
  if (workspaces.some((item) => item.key === value)) return { name: 'workspace', key: value };
  if (value === 'tasks' || value === 'workflow') return { name: 'tasks', tab: 'tasks' };
  if (value === 'tasks/new') return { name: 'tasks', tab: 'tasks', create: true };
  if (value === 'requests') return { name: 'tasks', tab: 'requests' };
  if (value === 'task/') return { name: 'tasks', tab: 'tasks' };
  if (value.startsWith('task/')) return { name: 'task', id: value.slice(5) };
  if (value === 'deliverables') return { name: 'deliverables' };
  if (value === 'performance') return { name: 'performance' };
  if (value === 'knowledge' || value === 'documentation') return { name: 'knowledge' };
  if (value === 'settings' || value === 'admin') return { name: 'settings' };
  return { name: 'overview' };
}

function subscribe(callback: () => void) {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}

export function useHash() {
  return useSyncExternalStore(subscribe, () => window.location.hash, () => '');
}

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function useRoute(): Route | null {
  const [route, setRoute] = useState<Route | null>(null);

  useIsomorphicLayoutEffect(() => {
    const update = () => {
      const next = parseHash(window.location.hash);
      if (next.name === 'tasks' && next.tab === 'requests') {
        void import('../views/tasks-view');
        void import('../views/request-centre');
      }
      setRoute(next);
    };
    update();
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  return route;
}

export function navigate(hash: string) {
  window.location.hash = hash;
}
