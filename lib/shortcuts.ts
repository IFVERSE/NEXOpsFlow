export const navigationShortcuts = [
  ['o', 'overview', 'Overview'],
  ['w', 'my-workspace', 'My Workspace'],
  ['t', 'tasks', 'Tasks & Workflow'],
  ['d', 'deliverables', 'Deliverables'],
  ['p', 'performance', 'Performance'],
  ['k', 'knowledge', 'Knowledge Centre'],
] as const;

export function shortcut(key: string, { modifier, editing, prefix }: { modifier: boolean; editing: boolean; prefix: boolean }) {
  if (editing) return null;
  const normalized = key.toLowerCase();
  if (modifier) return normalized === 'k' ? 'search' : null;
  if (normalized === '?') return 'help';
  if (normalized === '/') return 'search';
  if (normalized === 'g') return 'prefix';
  return prefix ? navigationShortcuts.find(([letter]) => letter === normalized)?.[1] ?? null : null;
}
