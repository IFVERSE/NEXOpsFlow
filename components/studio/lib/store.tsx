'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { currentUser, stages, workspaces } from './workspace-data';
import type { Role, WorkspaceDefinition } from './workspace-data';
import type { HistoryEntry, NewTask, Task, TaskList } from './task-types';
import { saveTask } from './actions';
import { createClient } from '@/utils/supabase/client';

export type { HistoryEntry, NewTask, Task } from './task-types';
export type Organization = { id: string; name: string; template: string };
export type Progress = { visits: number; tourDone: boolean; openedWorkspace: boolean; checklistDismissed: boolean };


type WorkspaceData = { active: string; organizations: Organization[]; tasks: Record<string, Task[]> };

export const researchTask = 'research-seo';
const initialCopy = 'Top keywords: waec past questions, jamb cbt practice, neco timetable.\n\nSearch intent: students want free practice questions with answers.\n\nContent gap: exam-day tips and school-specific cut-off marks.';

const initialTasks: Task[] = [
  { id: researchTask, title: 'Research SEO Trends and Keywords', workspace: 0, status: 'In progress', due: '2026-12-10', description: 'Discover what students are searching for and find new opportunities. Summarise top keywords, search intent and three content gaps for Examtice.', draft: initialCopy, version: 2, history: [{ label: 'v2 submitted', note: 'Dec 9, 2026' }, { label: 'Revision requested', note: 'Add search volume.' }, { label: 'v1 submitted', note: 'Dec 8, 2026' }] },
  { id: 'newsletter', title: 'Publish weekly newsletter', workspace: 4, status: 'In progress', due: '2026-12-11' },
  { id: 'keywords', title: 'Keyword cluster report', workspace: 0, status: 'In review', due: '2026-12-09', version: 1, draft: 'Group keywords by search intent and map each cluster to a landing page.' },
  { id: 'briefs', title: 'Write 5 blog briefs', workspace: 1, status: 'To do', due: '2026-12-12' },
  { id: 'meta', title: 'Audit meta titles', workspace: 6, status: 'To do', due: '2026-12-14' },
  { id: 'schema', title: 'Homepage schema markup', workspace: 6, status: 'Approved', due: '2026-12-06', completed: '2026-12-06', version: 1, draft: 'JSON-LD for the homepage using EducationalOrganization and WebSite.' },
  { id: 'social', title: 'Social calendar for December', workspace: 2, status: 'Approved', due: '2026-12-05', completed: '2026-12-05', version: 1, draft: 'Twelve posts planned around registration deadlines.' },
];

const initialOrganization: Organization = { id: 'demo', name: 'Examtice', template: 'Examtice' };
const seed: WorkspaceData = { active: 'demo', organizations: [initialOrganization], tasks: { demo: initialTasks } };
const initialProgress: Progress = { visits: 0, tourDone: false, openedWorkspace: false, checklistDismissed: false };

const dataKey = 'nexopsflow-studio-demo-v1';
const progressKey = 'nexopsflow-progress-v1';
const sessionKey = 'nexopsflow-session-v1';

export function dateLabel(value: string, full = false) {
  if (!value) return 'No due date';
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: full ? 'numeric' : undefined, timeZone: 'UTC' }).format(new Date(value));
}

export function isOverdue(task: Task) {
  if (task.status === 'Approved' || !task.due) return false;
  return task.due < new Date().toISOString().slice(0, 10);
}

export function stageFor(task: Task) {
  if (task.status === 'Approved') return stages.length;
  if (task.status === 'In review') return 5;
  if (task.status === 'In progress') return task.id === researchTask ? 4 : 1;
  return 0;
}

type StoreValue = {
  ready: boolean;
  connected: boolean;
  role: Role;
  tasks: Task[];
  organizations: Organization[];
  organization: Organization;
  progress: Progress;
  canReview: boolean;
  canAdminister: boolean;
  accessibleWorkspaces: WorkspaceDefinition[];
  assignedWorkspace: WorkspaceDefinition;
  toast: { id: number; message: string } | null;
  notify: (message: string) => void;
  dismissToast: () => void;

  createTask: (input: NewTask) => Promise<string>;
  saveDraft: (task: Task, draft: string) => Promise<void>;
  submitTask: (task: Task, draft: string) => Promise<void>;
  reviewTask: (task: Task, decision: 'approve' | 'revise', note: string) => Promise<void>;
  setActiveOrganization: (id: string) => void;
  createOrganization: (name: string, template: string) => void;
  updateProgress: (patch: Partial<Progress>) => void;
};

const Store = createContext<StoreValue | null>(null);

export function useStore() {
  const value = useContext(Store);
  if (!value) throw new Error('useStore must be used inside StoreProvider');
  return value;
}

export function StoreProvider({ children, admin, initial }: { children: ReactNode; admin: boolean; initial?: TaskList | null }) {
  const [remote, setRemote] = useState(initial);
  const connected = initial !== undefined;
  const persist = useCallback(async (input: Parameters<typeof saveTask>[0]) => {
    if (!remote) throw new Error('Organization tasks unavailable. Refresh to retry.');
    try {
      const saved = await saveTask(input);
      setRemote(current => current && ({
        ...current, tasks: [saved, ...current.tasks.filter(item => item.id !== saved.id)],
      }));
      return saved;
    } catch {
      throw new Error('Change not confirmed. Refresh to check the task and your access.');
    }
  }, [remote]);
  const [data, setData] = useState<WorkspaceData>(seed);
  const [progress, setProgress] = useState<Progress>(initialProgress);
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState<StoreValue['toast']>(null);
  const [profileName, setProfileName] = useState<string | null>(null);

  useEffect(() => {
    if (!admin && !connected) return;
    let active = true;
    void createClient().auth.getUser().then(async ({ data }) => {
      if (!active || !data.user) return;
      const name = typeof data.user.user_metadata.display_name === 'string'
        ? data.user.user_metadata.display_name.trim()
        : '';
      const fallback = data.user.email?.split('@')[0] ?? 'My account';
      setProfileName(name || fallback);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [admin, connected]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(dataKey);
      if (stored) setData(JSON.parse(stored) as WorkspaceData);
      const storedProgress = localStorage.getItem(progressKey);
      let next = storedProgress ? { ...initialProgress, ...(JSON.parse(storedProgress) as Partial<Progress>) } : initialProgress;
      if (!sessionStorage.getItem(sessionKey)) {
        sessionStorage.setItem(sessionKey, '1');
        next = { ...next, visits: next.visits + 1 };
      }
      setProgress(next);
    } catch {
      setProgress({ ...initialProgress, visits: 1 });
    }

    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(dataKey, JSON.stringify(data));
      localStorage.setItem(progressKey, JSON.stringify(progress));
    } catch {}
  }, [data, progress, ready]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const notify = useCallback((message: string) => setToast({ id: Date.now(), message }), []);
  const dismissToast = useCallback(() => setToast(null), []);

  const saveLocal = useCallback((task: Task) => {
    setData((current) => {
      const tasks = current.tasks[current.active] ?? [];
      const next = tasks.some((item) => item.id === task.id) ? tasks.map((item) => (item.id === task.id ? task : item)) : [...tasks, task];
      return { ...current, tasks: { ...current.tasks, [current.active]: next } };
    });
  }, []);

  const createTask = useCallback(async (input: NewTask) => {
    if (connected) return (await persist(input)).id;
    const id = crypto.randomUUID();
    saveLocal({ id, title: input.title, workspace: input.workspace, due: input.due, description: input.description, status: 'To do' });
    return id;
  }, [connected, persist, saveLocal]);

  const saveDraft = useCallback(async (task: Task, draft: string) => {
    if (connected) {
      await persist({ id: task.id, action: 'save-draft', draft });
      return;
    }
    saveLocal({ ...task, draft, status: task.status === 'To do' && draft.trim() ? 'In progress' : task.status });
  }, [connected, persist, saveLocal]);

  const submitTask = useCallback(async (task: Task, draft: string) => {
    if (connected) {
      await persist({ id: task.id, action: 'submit', draft });
      return;
    }
    const at = new Date().toISOString();
    const version = (task.version ?? 0) + 1;
    saveLocal({
      ...task, status: 'In review', draft, version, submitted: at, completed: undefined,
      history: [{ label: 'v' + version + ' submitted', note: '', at, content: draft }, ...(task.history ?? [])],
    });
  }, [connected, persist, saveLocal]);

  const reviewTask = useCallback(async (task: Task, decision: 'approve' | 'revise', note: string) => {
    if (connected) {
      await persist({ id: task.id, action: decision === 'approve' ? 'approve' : 'request-revision', note });
      return;
    }
    const at = new Date().toISOString();
    const entry: HistoryEntry = { label: decision === 'approve' ? 'Approved' : 'Revision requested', note: note.trim(), at };
    saveLocal({
      ...task,
      status: decision === 'approve' ? 'Approved' : 'In progress',
      completed: decision === 'approve' ? at : undefined,
      history: [entry, ...(task.history ?? [])],
    });
  }, [connected, persist, saveLocal]);

  const setActiveOrganization = useCallback((active: string) => setData((current) => ({ ...current, active })), []);

  const createOrganization = useCallback((name: string, template: string) => {
    const id = crypto.randomUUID();
    setData((current) => ({ ...current, active: id, organizations: [...current.organizations, { id, name, template }] }));
  }, []);

  const updateProgress = useCallback((patch: Partial<Progress>) => {
    try {
      const saved = localStorage.getItem(progressKey);
      const current = saved ? { ...initialProgress, ...(JSON.parse(saved) as Partial<Progress>) } : initialProgress;
      localStorage.setItem(progressKey, JSON.stringify({ ...current, ...patch }));
    } catch {}
    setProgress((current) => ({ ...current, ...patch }));
  }, []);

  const value = useMemo<StoreValue>(() => {
    const organization = data.organizations.find((item) => item.id === data.active) ?? initialOrganization;
    const role: Role = remote?.role ?? 'Contributor';
    const canAdminister = admin;
    const accessibleWorkspaces = connected || admin ? workspaces : workspaces.filter(item => item.key === currentUser.workspace);
    return {
      ready,
      connected,
      role,
      profileName,
      tasks: connected ? remote?.tasks ?? [] : data.tasks[data.active] ?? [],
      organizations: data.organizations,
      organization,
      progress,
      canReview: role !== 'Contributor',
      canAdminister,
      accessibleWorkspaces,
      assignedWorkspace: workspaces.find((item) => item.key === currentUser.workspace) ?? workspaces[0],
      toast,
      notify,
      dismissToast,
      createTask,
      saveDraft,
      submitTask,
      reviewTask,
      setActiveOrganization,
      createOrganization,
      updateProgress,
    };
  }, [data, admin, connected, remote, progress, ready, toast, notify, dismissToast, createTask, saveDraft, submitTask, reviewTask, setActiveOrganization, createOrganization, updateProgress, profileName]);

  return <Store.Provider value={value}>{children}</Store.Provider>;
}
