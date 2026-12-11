'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { workspaceAccess } from '@/lib/workspace-data';

export type ActionState = { kind: 'success' | 'error'; message: string } | null;

const recordId = z.uuid();
const submission = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(8000),
});
const decision = z.enum(['approved', 'changes_requested', 'rejected']);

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
