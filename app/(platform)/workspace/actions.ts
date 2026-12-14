'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { workspaceAccess } from '@/lib/workspace-data';
import { taskStatus } from '@/lib/workspace-policy';
import type { MutationResult } from '@/lib/use-optimistic-action';

export type ActionState = { kind: 'success' | 'error'; message: string } | null;

const recordId = z.uuid();
const submission = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(8000),
});
const decision = z.enum(['approved', 'changes_requested', 'rejected']);
const taskValue = z.object({
  status: taskStatus,
  revision: z.number().int().nonnegative(),
  previous: z.enum(['open', 'in_progress']).nullable(),
});
export type TaskValue = z.infer<typeof taskValue>;

export async function toggleTaskStatus(workspaceKey: string, organizationId: string, id: string, revision: number, key: string): Promise<MutationResult<TaskValue>> {
  const input = z.tuple([recordId, z.number().int().min(0).max(2147483647), recordId]).safeParse([id, revision, key]);
  if (!input.success) return { kind: 'error', message: 'Open the task again and retry.' };
  const access = await workspaceAccess(workspaceKey, organizationId);
  if (access.state !== 'ready') return { kind: 'error', message: 'Workspace access is required.' };
  const { data, error } = await access.supabase.rpc('toggle_workspace_task', {
    p_workspace_id: access.workspace.id, p_record_id: id, p_expected_revision: revision, p_mutation_id: key,
  });
  if (error?.code === '42501') return { kind: 'error', message: 'Only the assigned user can change this task.' };
  if (data?.conflict) {
    revalidatePath(`/workspace/${workspaceKey}`);
    return { kind: 'error', message: 'This task changed elsewhere. Check its current status and try again.' };
  }
  const updated = taskValue.safeParse(data);
  if (error || !updated.success) return { kind: 'error', message: 'Could not save the task. Try again.' };
  revalidatePath(`/workspace/${workspaceKey}`);
  return { kind: 'success', value: updated.data, message: updated.data.status === 'completed' ? 'Task completed.' : 'Task reopened.' };
}

export async function applyWorkspaceAction(
  workspaceKey: string, organizationId: string, _previous: ActionState, form: FormData,
): Promise<ActionState> {
  const access = await workspaceAccess(workspaceKey, organizationId);
  if (access.state !== 'ready') return { kind: 'error', message: 'Workspace access is required.' };

  const id = recordId.safeParse(form.get('recordId'));
  if (!id.success) return { kind: 'error', message: 'Open the workspace again and retry this action.' };
  const action = form.get('workspaceAction');
  const common = { p_workspace_id: access.workspace.id, p_record_id: id.data };

  let payload: Record<string, string>;
  let success: string;
  if (action === 'save_draft' || action === 'submit') {
    const input = submission.safeParse({ title: form.get('title'), body: form.get('body') });
    if (!input.success) return { kind: 'error', message: 'Enter a title and deliverable text within the limits shown.' };
    payload = { p_action: action, p_title: input.data.title, p_body: input.data.body };
    success = action === 'submit' ? 'Deliverable submitted.' : 'Draft saved.';
  } else if (action === 'complete_task') {
    payload = { p_action: action };
    success = 'Task completed.';
  } else if (action === 'begin_review' || action === 'decide') {
    if (access.workspace.role === 'member') return { kind: 'error', message: 'Reviewer permission is required.' };
    payload = { p_action: action };
    success = 'Review started.';
    if (action === 'decide') {
      const selected = decision.safeParse(form.get('decision'));
      const comment = z.string().trim().max(2000).safeParse(form.get('comment'));
      if (!selected.success || !comment.success || (!comment.data && selected.data !== 'approved')) {
        return { kind: 'error', message: 'Choose a decision and enter a reason when rejecting or requesting changes.' };
      }
      payload.p_decision = selected.data;
      payload.p_body = comment.data;
      success = 'Review decision saved.';
    }
  } else {
    return { kind: 'error', message: 'Choose a valid workspace action.' };
  }

  try {
    const { error } = await access.supabase.rpc('apply_workspace_action', { ...common, ...payload });
    if (error?.code === '42501') return { kind: 'error', message: 'You do not have permission to make this change.' };
    if (error?.code === '23514') return { kind: 'error', message: 'This item changed. Refresh the workspace and try again.' };
    if (error) return { kind: 'error', message: 'The change could not be saved. Try again.' };
  } catch {
    return { kind: 'error', message: 'The change could not be saved. Try again.' };
  }
  revalidatePath(`/workspace/${workspaceKey}`);
  return { kind: 'success', message: success };
}
