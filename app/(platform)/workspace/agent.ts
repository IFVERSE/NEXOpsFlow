'use server';
import { workspaceMemberships } from '@/lib/workspace-data';
import {workerUrl} from '@/lib/worker-url';

export async function command(workspace: string, input: Record<string,string|boolean|string[]>) {
  const access = await workspaceMemberships();
  if (access.state !== 'ready') return { error: 'Sign in again to access workflows.' };
  if (!access.memberships.some(item => item.id === workspace)) return { error: 'Workspace assignment required.' };
  const { data } = await access.supabase.auth.getSession();
  if (!data.session) return { error: 'Session expired. Sign in again.' };
  try {
    const response = await fetch(workerUrl('/workspace'), {
      method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(120000),
      headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, workspace }),
    });
    if (response.ok) return { data: await response.json() };
    if (response.status === 401) return { error: 'Sign in again.' };
    if (response.status === 403) return { error: 'Your role cannot perform this action.' };
    if (response.status === 409) return { error: 'Workflow changed. Refresh and retry.' };
    if (response.status === 422) return { error: 'Check your input and required consent.' };
  } catch { /* Keep upstream errors private. */ }
  return { error: 'Worker unavailable. Refresh to retry.' };
}

export async function workerHealth(workspace: string) {
  const access = await workspaceMemberships();
  if (access.state !== 'ready') return { error: 'Sign in again to view worker status.' };
  if (!access.memberships.some(item => item.id === workspace)) return { error: 'Workspace assignment required.' };
  const { data } = await access.supabase.auth.getSession();
  if (!data.session) return { error: 'Session expired. Sign in again.' };

  try {
    const response = await fetch(workerUrl('/health'), {
      method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return { error: 'Worker status is temporarily unavailable.' };
    const body = await response.json() as { status?: unknown; workers?: unknown };
    if (body.status !== 'online' || !body.workers || typeof body.workers !== 'object' || Array.isArray(body.workers)) {
      return { error: 'Worker status is temporarily unavailable.' };
    }
    const source = body.workers as Record<string, unknown>;
    const workers = Object.fromEntries(['intelligence', 'seo', 'brief'].flatMap(name => {
      const candidate = source[name];
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
      const row = candidate as Record<string, unknown>;
      return [[name, {
        state: typeof row.state === 'string' ? row.state : 'unknown',
        last_poll_at: typeof row.last_poll_at === 'number' && Number.isFinite(row.last_poll_at) ? row.last_poll_at : null,
        last_heartbeat_at: typeof row.last_heartbeat_at === 'number' && Number.isFinite(row.last_heartbeat_at) ? row.last_heartbeat_at : null,
        busy: row.busy === true,
        has_error: Boolean(row.last_error),
      }]];
    }));
    return { data: { status: 'online', workers } };
  } catch {
    return { error: 'Worker status is temporarily unavailable.' };
  }
}
