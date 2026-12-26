import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { workerUrl } from '@/lib/worker-url';

export const runtime = 'nodejs';

const response = (message: string, status: number) =>
  Response.json({ error: message }, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET(
  _request: Request,
  context: { params: Promise<{ workspace: string; requestId: string; deliverableId: string }> },
) {
  const { workspace, requestId, deliverableId } = await context.params;
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(workspace) ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(requestId) ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(deliverableId)) {
    return response('Deliverable not found.', 404);
  }

  try {
    const supabase = createClient(await cookies(), true);
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) return response('Sign in to download this deliverable.', 401);

    const path: `/workspace/${string}/requests/${string}/deliverables/${string}/download` =
      `/workspace/${workspace}/requests/${requestId}/deliverables/${deliverableId}/download`;
    const upstream = await fetch(workerUrl(path), {
      method: 'GET',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + data.session.access_token },
    });
    if (!upstream.ok) {
      if (upstream.status === 401) return response('Sign in again.', 401);
      if (upstream.status === 403) return response('Workspace access is required.', 403);
      if (upstream.status === 404) return response('Deliverable not found.', 404);
      if (upstream.status === 413) return response('This deliverable is too large to download.', 413);
      return response('The download service is temporarily unavailable.', 503);
    }

    const headers = new Headers();
    for (const name of ['content-type', 'content-disposition', 'x-content-type-options']) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    headers.set('Cache-Control', 'private, no-store');
    return new Response(upstream.body, { status: 200, headers });
  } catch {
    return response('The download service is temporarily unavailable.', 503);
  }
}
