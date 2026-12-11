export const primary = [
  ['home', 'Overview', 'overview'], ['user', 'My Workspace', 'workspaces'],
  ['list', 'Request Centre', 'requests'],
  ['tasks', 'Tasks & Workflow', 'workflow'], ['folder', 'Deliverables', 'deliverables'],
  ['perf', 'Performance', 'performance'], ['book', 'Knowledge Centre', 'documentation'],
  ['gear', 'Settings', 'profile'],
] as const;
export const workspaces = [
  ['search', 'Research & Intelligence', 'research', '#2f7bff'],
  ['pen', 'Content & Editorial', 'content', '#8b5cf6'],
  ['share', 'Social Media & Community', 'social', '#1fb86e'],
  ['perf', 'Marketing & Growth', 'marketing', '#ff7a1f'],
  ['mail', 'Email & Retention', 'email', '#2aa8e8'],
  ['db', 'Data & Database Ops', 'data', '#7c5cff'],
  ['code', 'Engineering & Technical SEO', 'engineering', '#1fb86e'],
] as const;
export const stats = [
  ['bolt', 'Active Tasks', 12, '↑ +20%', '#2f7bff', 'active', '1,44 17,27 34,35 50,13 67,20 83,2 99,10'],
  ['check', 'Awaiting Review', 4, '↑ +0%', '#7c5cff', 'review', '1,27 17,44 34,18 50,35 67,10 83,27 99,2'],
  ['check', 'Completed', 28, '↑ +35%', '#1fd38a', 'completed', '1,44 17,38 34,26 50,32 67,14 83,20 99,2'],
  ['clock', 'Overdue', 2, '↓ -50%', '#ff8a1f', 'overdue', '1,2 17,19 34,10 50,35 67,27 83,44 99,19'],
] as const;
export const stages = ['Research', 'Validate', 'Create', 'Optimise', 'Implement', 'Publish', 'Promote'] as const;
export const activity = [
  ['Research brief submitted', 'Info Team', '2h ago', 'Approved', '#1fd38a'],
  ['Content awaiting approval', 'Blogger', '3h ago', 'Pending', '#2f7bff'],
  ['SEO optimization completed', 'Digital Marketer', '4h ago', 'Done', '#7c5cff'],
] as const;
export const periods = {
  30: { points: [[2,106],[51,71],[90,93],[130,56],[170,61],[200,23],[248,21],[278,3],[318,29]], metrics: ['245K', '+48%', '12.8%', '+2.1%'] },
  7: { points: [[2,114],[55,83],[108,91],[160,56],[214,62],[267,33],[318,15]], metrics: ['62K', '+12%', '13.1%', '+0.3%'] },
} as const;
