import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function workspaceFileAccess(workspace: string) {
  if (!UUID.test(workspace)) return { error: Response.json({ error: 'Workspace not found.' }, { status: 404 }) } as const;
  try {
    const supabase = createClient(await cookies(), true);
    const { data: identity, error: authError } = await supabase.auth.getUser();
    if (authError || !identity.user || identity.user.is_anonymous) {
      return { error: Response.json({ error: 'Sign in to access workspace files.' }, { status: 401 }) } as const;
    }
    const { data: membership, error: membershipError } = await supabase
      .from('workspace_members')
      .select('role_key')
      .eq('workspace_id', workspace)
      .eq('user_id', identity.user.id)
      .maybeSingle();
    if (membershipError) {
      return { error: Response.json({ error: 'Workspace access is temporarily unavailable.' }, { status: 503 }) } as const;
    }
    if (!membership) {
      return { error: Response.json({ error: 'Workspace access is required.' }, { status: 403 }) } as const;
    }
    return { supabase, userId: identity.user.id, role: membership.role_key } as const;
  } catch {
    return { error: Response.json({ error: 'Workspace access is temporarily unavailable.' }, { status: 503 }) } as const;
  }
}
