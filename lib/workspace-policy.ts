import { z } from 'zod';

export const WORKSPACE_ROLES = ['member', 'reviewer', 'admin'] as const;
export const workspaceRole = z.enum(WORKSPACE_ROLES);
export type WorkspaceRole = z.infer<typeof workspaceRole>;

export const DELIVERABLE_STATUSES = ['draft', 'submitted', 'in_review', 'changes_requested', 'approved', 'rejected'] as const;
export const deliverableStatus = z.enum(DELIVERABLE_STATUSES);
export const DELIVERABLE_LABELS: Record<z.infer<typeof deliverableStatus>, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  in_review: 'In Review',
  changes_requested: 'Changes Requested',
  approved: 'Approved',
  rejected: 'Rejected',
};

export const TASK_STATUSES = ['open', 'in_progress', 'completed'] as const;
export const taskStatus = z.enum(TASK_STATUSES);
export const TASK_LABELS: Record<z.infer<typeof taskStatus>, string> = {
  open: 'Open', in_progress: 'In Progress', completed: 'Completed',
};

// ASSUMPTION: A reviewer or administrator makes one decision per review cycle.
export function canReview(role: WorkspaceRole, actor: string, author: string) {
  return actor !== author && (role === 'reviewer' || role === 'admin');
}

export function canTransition(from: z.infer<typeof deliverableStatus>, to: z.infer<typeof deliverableStatus>) {
  if (from === 'draft' || from === 'changes_requested') return to === 'submitted';
  if (from === 'submitted') return to === 'in_review';
  return from === 'in_review' && (to === 'changes_requested' || to === 'approved' || to === 'rejected');
}
