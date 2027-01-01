'use client';

import { useEffect, useSyncExternalStore } from 'react';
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

export function useRoute(): Route | null {
  // Read the hash as an external store so the rendered route changes in the
  // same update as the URL, rather than one effect later. This prevents the
  // previous page remaining visible while a lazy route is suspended.
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash || '#overview',
    () => null,
  );
  const route = hash === null ? null : parseHash(hash);

  useEffect(() => {
    if (route?.name === 'tasks' && route.tab === 'requests') {
      void import('../views/request-centre');
    }
  }, [route?.name, route?.name === 'tasks' ? route.tab : undefined]);

  return route;
}

export function navigate(hash: string) {
  window.location.hash = hash;
}
