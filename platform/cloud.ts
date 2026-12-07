import { createClient } from '@supabase/supabase-js';
import { roleNames } from './catalog';
import { readState, type Organization } from './model';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const cloud = url && key ? createClient(url, key) : null;

type Role = typeof roleNames[number];
type DatabaseOrganization = {
  id: string; name: string; template: string;
  workspaces: Organization['workspaces'];
  workflow_tasks: Array<{
    id: string; title: string; workspace: string; stage: string; due: string | null; status: string; review: string;
    deliverable_versions: Array<{ body: string; created_at: string; version: number }>;
  }>;
};

export async function getCloudData() {
  if (!cloud) throw new Error('Supabase is not configured.');
  const [organizations, memberships] = await Promise.all([
    cloud.from('organizations').select('id,name,template,workspaces(id,name,description),workflow_tasks(id,title,workspace,stage,due,status,review,deliverable_versions(body,created_at,version))'),
    cloud.from('organization_members').select('org_id,role'),
  ]);
  if (organizations.error) throw organizations.error;
  if (memberships.error) throw memberships.error;
  const records = (organizations.data as DatabaseOrganization[]).map(({ workflow_tasks, ...organization }) => ({
    ...organization,
    tasks: workflow_tasks.map(({ deliverable_versions, due, ...task }) => ({
      ...task, due: due ?? '', versions: [...deliverable_versions].sort((a, b) => a.version - b.version)
        .map(({ body, created_at }) => ({ body, date: new Date(created_at).toISOString() })),
    })),
  }));
  const roleMap: Record<string, Role> = Object.fromEntries(memberships.data
    .filter(({ role }) => roleNames.includes(role))
    .map(({ org_id, role }) => [org_id, role]));
  if (!records.length) return { organizations: [], roleMap };
  const parsed = readState(JSON.stringify({ active: records[0].id, organizations: records }));
  if (parsed.active !== records[0].id) throw new Error('Organization data has an unsupported format.');
  return { organizations: parsed.organizations, roleMap };
}
