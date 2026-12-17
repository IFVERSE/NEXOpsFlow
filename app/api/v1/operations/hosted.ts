import { cookies } from 'next/headers';
import { createClient } from '../../../../utils/supabase/server';
import { priorities } from '../../../operations-contract';
import type { Operation, Operations } from '../../../operations-contract';
import { workerUrl } from '@/lib/worker-url';

type RequestRow = {
  id: string;
  title: string;
  description: string;
  priority: Operation['priority'];
  created_at: string;
  workflow_runs: {
    id: string;
    workflow_id: Operation['run']['workflowId'];
    status: Operation['run']['status'];
    tool_runs: { tool_id: string; status: Operation['run']['steps'][number]['status']; position: number }[];
    execution_deliverables: Operation['deliverable'][];
  }[];
  execution_events: { event_type: Operation['events'][number]['type']; occurred_at: string; id: number }[];
};

function response(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function operation(row: RequestRow): Operation {
  const run = row.workflow_runs[0];
  return {
    id: row.id, title: row.title, description: row.description, priority: row.priority, createdAt: row.created_at,
    run: {
      id: run.id, workflowId: run.workflow_id, status: run.status,
      steps: run.tool_runs.sort((a, b) => a.position - b.position).map(step => ({ toolId: step.tool_id, status: step.status })),
    },
    deliverable: run.execution_deliverables[0] ?? null,
    events: row.execution_events.sort((a, b) => a.id - b.id).map(event => ({ type: event.event_type, at: event.occurred_at })),
  };
}

function upstreamError(status: number) {
  if (status === 401) return response({ error: 'Sign in to open your organization requests.' }, 401);
  if (status === 403) return response({ error: 'You need membership in this organization.' }, 403);
  if (status === 409) return response({ error: 'This submission ID already belongs to a different request.' }, 409);
  return response({ error: 'Hosted request service unavailable.' }, 503);
}

export async function hostedOperations(body?: string) {
  try {
    const supabase = createClient(await cookies(), true);
    const { data: identity, error: authError } = await supabase.auth.getClaims();
    if (authError && (!authError.status || authError.status >= 500 || authError.status === 429)) {
      return upstreamError(503);
    }
    if (!identity?.claims.sub) return upstreamError(401);

    const configuredOrganization = (await cookies()).get('nexops-org')?.value || process.env.NEXOPS_ORGANIZATION_ID;
    let membershipQuery = supabase.from('organization_memberships').select('organization_id').limit(2);
    if (configuredOrganization) membershipQuery = membershipQuery.eq('organization_id', configuredOrganization);
    const membership = await membershipQuery;
    if (membership.error) return upstreamError(membership.status);
    if (!membership.data.length) return upstreamError(403);
    if (membership.data.length > 1) {
      return response({ error: 'Ask your administrator to select an organization for this deployment.' }, 409);
    }
    const organizationId = membership.data[0].organization_id;

    let query = supabase.from('operational_requests')
      .select('id,title,description,priority,created_at,workflow_runs!inner(id,workflow_id,status,tool_runs(tool_id,status,position),execution_deliverables(title,content)),execution_events(event_type,occurred_at,id)')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(25);
    if (body !== undefined) {
      let input;
      try { input = JSON.parse(body); } catch { return response({ error: 'Send a valid request.' }, 400); }
      const title = typeof input?.title === 'string' ? input.title.trim() : '';
      const description = typeof input?.description === 'string' ? input.description.trim() : '';
      if (!title || title.length > 120 || !description || description.length > 4000 ||
          !priorities.includes(input?.priority) || typeof input?.submissionId !== 'string' ||
          !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(input.submissionId)) {
        return response({ error: 'Enter a title, description and valid priority.' }, 400);
      }
      const created = await supabase.rpc('enqueue_request_brief', {
        p_organization_id: organizationId, p_submission_id: input.submissionId,
        p_title: title, p_description: description, p_priority: input.priority,
      });
      if (created.error) return upstreamError(created.status);
      await fetch(workerUrl('/health'), {
        cache:'no-store', signal:AbortSignal.timeout(5000),
      }).catch(() => undefined);
      query = query.eq('id', created.data);
    }

    const result = await query.overrideTypes<RequestRow[], { merge: false }>();
    if (result.error) return upstreamError(result.status);
    const requests = result.data.map(operation);
    if (body !== undefined) return requests[0] ? response(requests[0], 202) : upstreamError(403);
    return response({ source: 'supabase', tools: [
      { id: 'normalize-request@1', title: 'Normalize request text' },
      { id: 'format-brief@1', title: 'Format request brief' },
      { id: 'groq-plan@1', title: 'Suggest a plan with Groq' },
    ], requests } satisfies Operations);
  } catch {
    return upstreamError(503);
  }
}
