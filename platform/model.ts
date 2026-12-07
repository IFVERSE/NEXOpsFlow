import { z } from 'zod';
import { stages, templates, type Template, type Workspace } from './catalog';

export const statuses = ['Planned', 'In progress', 'In review', 'Revision requested', 'Approved'] as const;
export const taskInput = z.object({
  title: z.string().trim().min(3).max(100),
  workspace: z.string().min(1),
  stage: z.enum(stages),
  due: z.union([z.iso.date(), z.literal('')]),
});
const entry = z.object({ body: z.string().trim().min(10).max(8000), date: z.iso.datetime() });
const taskSchema = taskInput.extend({
  id: z.string(),
  status: z.enum(statuses),
  versions: z.array(entry),
  review: z.string().max(2000),
});
const workspaceSchema = z.object({ id: z.string(), name: z.string(), description: z.string() });
const organizationSchema = z.object({
  id: z.string(), name: z.string(), template: z.enum(['examtice', 'edtech', 'software', 'agency']),
  workspaces: z.array(workspaceSchema), tasks: z.array(taskSchema),
});
const stateSchema = z.object({ active: z.string(), organizations: z.array(organizationSchema).min(1) });
export type Task = z.infer<typeof taskSchema>;
export type TaskInput = z.infer<typeof taskInput>;
export type Organization = z.infer<typeof organizationSchema>;
export type State = z.infer<typeof stateSchema>;
export type Action = 'start' | 'submit' | 'approve' | 'revise';

function workspacesFor(template: Template): Workspace[] {
  return templates[template].map(([id, name, description]) => ({ id, name, description }));
}

export function createTask(input: TaskInput, id: string): Task {
  return { ...taskInput.parse(input), id, status: 'Planned', versions: [], review: '' };
}

export function createOrganization(id: string, name: string, template: Template): Organization {
  return { id, name: name.trim(), template, workspaces: workspacesFor(template), tasks: [] };
}

const examtice = createOrganization('examtice', 'Examtice', 'examtice');
const pilotPlan = [
  ['Validate JAMB search intent', 'research', 'Research'],
  ['Reconcile the exam catalogue', 'data', 'Validate'],
  ['Draft the approved JAMB pilot guide', 'editorial', 'Create'],
  ['Verify robots.txt and exam 404s', 'engineering', 'Implement'],
  ['Prepare tracked launch links', 'marketing', 'Promote'],
  ['Plan the pilot distribution calendar', 'social', 'Promote'],
  ['Draft an opt-in pilot update', 'email', 'Promote'],
] as const;
examtice.tasks = pilotPlan.map(([title, workspace, stage], index) =>
  createTask({ title, workspace, stage, due: '' }, `pilot-${index + 1}`));
export const initialState: State = { active: examtice.id, organizations: [examtice] };

export function readState(serialized: string | null): State {
  try {
    const result = stateSchema.safeParse(JSON.parse(serialized ?? 'null'));
    if (result.success && result.data.organizations.some((org) => org.id === result.data.active)) return result.data;
  } catch {
    // Recover from unavailable or malformed browser storage.
  }
  return initialState;
}

export function transitionTask(task: Task, action: Action, body: string, date: string): Task {
  const text = body.trim();
  if (action === 'start' && task.status === 'Planned') return { ...task, status: 'In progress' };
  if (action === 'submit' && ['In progress', 'Revision requested'].includes(task.status)) {
    return {
      ...task, status: 'In review', review: '',
      versions: [...task.versions, entry.parse({ body: text, date })],
    };
  }
  if (task.status === 'In review') {
    if (action === 'approve') return { ...task, status: 'Approved' };
    if (action === 'revise' && text.length >= 3 && text.length <= 2000) {
      return { ...task, status: 'Revision requested', review: text };
    }
  }
  throw new Error('This action needs a valid status and review details.');
}
