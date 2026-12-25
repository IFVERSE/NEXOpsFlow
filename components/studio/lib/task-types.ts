import type { Role, Status } from './workspace-data';

export type HistoryEntry = { label: string; note: string; at?: string; content?: string };

export type Task = {
  id: string;
  title: string;
  mine?: boolean;
  workspace: number;
  status: Status;
  due: string;
  description?: string;
  draft?: string;
  version?: number;
  history?: HistoryEntry[];
  completed?: string;
  submitted?: string;
};

export type TaskList = { source: 'supabase'; role: Role; tasks: Task[] };

export type TaskAction =
  | { action: 'save-draft'; draft: string }
  | { action: 'submit'; draft: string }
  | { action: 'approve'; note?: string }
  | { action: 'request-revision'; note: string };

export type NewTask = { title: string; workspace: number; due: string; description: string };
