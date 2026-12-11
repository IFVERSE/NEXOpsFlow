import { hostedConfig, sessionToken, supabaseFetch } from '../../../supabase-server';
import { priorities } from '../../../operations-contract';
import type { Operation, Operations } from '../../../operations-contract';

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
  const config = hostedConfig();
  if (!config) return upstreamError(503);
  const token = await sessionToken();
  if (!token) return upstreamError(401);
  const organization = 'eq.' + config.organizationId;
  try {
    const membership = await supabaseFetch('/rest/v1/organization_memberships?' +
      new URLSearchParams({ select: 'organization_id', organization_id: organization, limit: '1' }), undefined, token);
    if (!membership.ok) return upstreamError(membership.status);
    if (!(await membership.json()).length) return upstreamError(403);

    const query = new URLSearchParams({
      organization_id: organization, order: 'created_at.desc,id.desc', limit: '25',
      select: 'id,title,description,priority,created_at,workflow_runs!inner(id,workflow_id,status,tool_runs(tool_id,status,position),execution_deliverables(title,content)),execution_events(event_type,occurred_at,id)',
    });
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
      const created = await supabaseFetch('/rest/v1/rpc/enqueue_request_brief', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          p_organization_id: config.organizationId, p_submission_id: input.submissionId,
          p_title: title, p_description: description, p_priority: input.priority,
        }),
      }, token);
      if (!created.ok) return upstreamError(created.status);
      query.set('id', 'eq.' + await created.json());
    }

    const result = await supabaseFetch('/rest/v1/operational_requests?' + query, undefined, token);
    if (!result.ok) return upstreamError(result.status);
    const requests = (await result.json() as RequestRow[]).map(operation);
    if (body !== undefined) return requests[0] ? response(requests[0], 202) : upstreamError(403);
    return response({ source: 'supabase', tools: [], requests } satisfies Operations);
  } catch {
    return upstreamError(503);
  }
}
