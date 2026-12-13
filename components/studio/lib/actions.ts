'use server';

import { platformSession } from '@/lib/platform-access';
import {cookies} from 'next/headers';
import { workspaces, type Role, type Status } from './workspace-data';
import type { NewTask, Task, TaskAction, TaskList } from './task-types';

type TaskRow = {
  id: string;
  created_by: string;
  title: string;
  description: string;
  workspace_key: string;
  status: Status;
  due_date: string | null;
  draft: string;
  version: number;
  submitted_at: string | null;
  completed_at: string | null;
  studio_history: { id: number; label: string; note: string; content: string | null; occurred_at: string }[];
};

const select = 'id,created_by,title,description,workspace_key,status,due_date,draft,version,submitted_at,completed_at,studio_history(id,label,note,content,occurred_at)';

const roleLabels: Record<string, Role> = { admin: 'Admin', reviewer: 'Supervisor', operator: 'Contributor', member: 'Contributor' };


function toTask(row: TaskRow, userId: string): Task {
  return {
    id: row.id,
    mine: row.created_by === userId,
    title: row.title,
    workspace: Math.max(0, workspaces.findIndex((item) => item.key === row.workspace_key)),
    status: row.status,
    due: row.due_date ?? '',
    description: row.description,
    draft: row.draft,
    version: row.version,
    submitted: row.submitted_at ?? undefined,
    completed: row.completed_at ?? undefined,
    history: [...row.studio_history]
      .sort((a, b) => b.id - a.id)
      .map((entry) => ({ label: entry.label, note: entry.note, at: entry.occurred_at, content: entry.content ?? undefined })),
  };
}



async function context() {
  const session = await platformSession();
  if (session.state !== 'ready') throw new Error('Sign in required.');
  const { supabase, userId } = session;
  let query = supabase.from('organization_memberships').select('organization_id,role').eq('user_id', userId);
  const configured = (await cookies()).get('nexops-org')?.value || process.env.NEXOPS_ORGANIZATION_ID;
  if (configured) query = query.eq('organization_id', configured);
  const { data } = await query.single().throwOnError();
  return { supabase, userId, tenant: data.organization_id as string, role: roleLabels[data.role] };
}

export async function loadTasks(): Promise<TaskList> {
  const { supabase, userId, tenant, role } = await context();
  const { data } = await supabase.from('studio_tasks').select(select).eq('organization_id', tenant)
    .order('created_at', { ascending: false }).limit(200).throwOnError();
  return { source: 'supabase', role, tasks: data.map(row => toTask(row, userId)) };
}

export async function saveTask(input: NewTask | (TaskAction & { id: string })): Promise<Task> {
  const { supabase, userId, tenant } = await context();
  let id: string;
  if (!('action' in input)) {
    const { data } = await supabase.rpc('studio_create_task', {
      p_organization_id: tenant, p_workspace_key: workspaces[input.workspace].key,
      p_title: input.title, p_description: input.description, p_due_date: input.due || null,
    }).throwOnError();
    id = data;
  } else {
    id = input.id;
    await supabase.from('studio_tasks').select('id').eq('organization_id', tenant).eq('id', id).single().throwOnError();
    if (input.action === 'submit' || input.action === 'save-draft') {
      await supabase.rpc(input.action === 'submit' ? 'studio_submit_task' : 'studio_save_task_draft',
        { p_task_id: id, p_draft: input.draft }).throwOnError();
    } else {
      await supabase.rpc('studio_review_task', {
        p_task_id: id, p_decision: input.action === 'approve' ? 'approve' : 'revise', p_note: input.note ?? '',
      }).throwOnError();
    }
  }
  const { data } = await supabase.from('studio_tasks').select(select)
    .eq('organization_id', tenant).eq('id', id).single().throwOnError();
  return toTask(data, userId);
}
