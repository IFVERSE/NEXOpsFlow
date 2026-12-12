import { cache } from 'react';
import { z } from 'zod';
import { platformSession } from './platform-access';
import { WORKSPACES, type WorkspaceArea } from './workspaces';
import { deliverableStatus, taskStatus, workspaceRole } from './workspace-policy';

type MembershipRow = {
  organization_id: string;
  workspace: { id: string; key: string; organization: { name: string } | null };
  role: { key: string };
};

export type WorkspaceMembership = {
  id: string;
  organizationId: string;
  organizationName?: string;
  config: (typeof WORKSPACES)[number];
  role: z.infer<typeof workspaceRole>;
};
export type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  status: z.infer<typeof taskStatus>;
  status_revision: number;
  status_before_completion: 'open' | 'in_progress' | null;
  due_at: string | null;
};
export type DeliverableRow = {
  id: string;
  title: string;
  body: string;
  status: z.infer<typeof deliverableStatus>;
  submitted_by: string;
  approvals: { decision: z.infer<typeof deliverableStatus>; comment: string | null; decided_at: string }[];
};

export const workspaceMemberships = cache(async () => {
  const session = await platformSession();
  if (session.state !== 'ready') return session;
  let query = session.supabase.from('workspace_members')
    .select('organization_id,workspace:workspaces!inner(id,key,organization:organizations(name)),role:roles!inner(key)')
    .eq('user_id', session.userId);
  const organization = process.env.NEXOPS_ORGANIZATION_ID;
  if (organization) query = query.eq('organization_id', organization);
  const result = await query.overrideTypes<MembershipRow[], { merge: false }>();
  if (result.error) return { state: 'unavailable' } as const;
  const memberships = result.data.flatMap((row): WorkspaceMembership[] => {
    const config = WORKSPACES.find((item) => item.key === row.workspace.key);
    const role = workspaceRole.safeParse(row.role.key);
    return config && role.success ? [{
      id: row.workspace.id, organizationId: row.organization_id, organizationName: row.workspace.organization?.name, config, role: role.data,
    }] : [];
  });
  return { ...session, memberships } as const;
});

export const workspaceAccess = cache(async (key: string, organization?: string) => {
  const result = await workspaceMemberships();
  if (result.state !== 'ready') return result;
  if (organization && !z.uuid().safeParse(organization).success) return { state: 'denied' } as const;
  const matches = result.memberships.filter((item) => item.config.key === key &&
    (!organization || item.organizationId === organization));
  if (matches.length > 1) return { state: 'ambiguous' } as const;
  const workspace = matches[0];
  return workspace ? { ...result, workspace } as const : { state: 'denied' } as const;
});

type ActiveWorkspace = Extract<Awaited<ReturnType<typeof workspaceAccess>>, { state: 'ready' }>;
const PAGE_SIZE = 12;

export async function loadWorkspaceArea(
  access: ActiveWorkspace, area: WorkspaceArea, page: number, filter?: string,
) {
  const start = (page - 1) * PAGE_SIZE;
  if (area === 'my-tasks' || area === 'overview') {
    let query = access.supabase.from('tasks').select('id,title,description,status,status_revision,status_before_completion,due_at')
      .eq('workspace_id', access.workspace.id).eq('assigned_to', access.userId)
      .order('priority', { ascending: false }).order('due_at', { ascending: true }).order('id');
    const status = taskStatus.safeParse(filter);
    if (area === 'overview') query = query.in('status', ['open', 'in_progress']).limit(1);
    else if (status.success) query = query.eq('status', status.data);
    if (area === 'my-tasks') query = query.range(start, start + PAGE_SIZE);
    const result = await query.overrideTypes<TaskRow[], { merge: false }>();
    return result.error ? { state: 'error' } as const : {
      state: 'tasks', tasks: result.data.slice(0, PAGE_SIZE), hasMore: result.data.length > PAGE_SIZE,
    } as const;
  }
  if (area === 'deliverables') {
    let query = access.supabase.from('deliverables')
      .select('id,title,body,status,submitted_by,approvals(decision,comment,decided_at)')
      .eq('workspace_id', access.workspace.id)
      .order('created_at', { ascending: false }).order('id')
      .order('decided_at', { referencedTable: 'approvals', ascending: false })
      .limit(1, { referencedTable: 'approvals' }).range(start, start + PAGE_SIZE);
    const status = deliverableStatus.safeParse(filter);
    if (status.success) query = query.eq('status', status.data);
    const result = await query.overrideTypes<DeliverableRow[], { merge: false }>();
    return result.error ? { state: 'error' } as const : {
      state: 'deliverables', deliverables: result.data.slice(0, PAGE_SIZE), hasMore: result.data.length > PAGE_SIZE,
    } as const;
  }
  return { state: 'tools' } as const;
}
