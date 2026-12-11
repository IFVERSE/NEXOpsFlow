import { sameOrigin } from '../../../supabase-server';
import { localExecutionEnabled, serverSupabaseConfig } from '../../../../utils/supabase/config';
import { hostedOperations } from './hosted';

const unavailable = () => Response.json(
  { error: 'Local execution service unavailable.' },
  { status: 503 },
);

async function forward(request: Request, body?: string) {
  // This single-user adapter is explicitly enabled for Next development only.
  if (!localExecutionEnabled()) {
    return unavailable();
  }
  const host = request.headers.get('host') ?? '';
  if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host)) return unavailable();
  const port = Number(process.env.NEXOPS_DEV_PORT ?? '8765');
  if (!Number.isInteger(port) || port < 1 || port > 65535) return unavailable();
  try {
    const upstream = await fetch(`http://127.0.0.1:${port}/v1/operations`, {
      method: request.method,
      body,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    return Response.json(await upstream.json(), { status: upstream.status, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return unavailable();
  }
}

export function GET(request: Request) {
  return !localExecutionEnabled() && serverSupabaseConfig() ? hostedOperations() : forward(request);
}

export async function POST(request: Request) {
  const hosted = !localExecutionEnabled() && serverSupabaseConfig();
  if (request.headers.get('sec-fetch-site') === 'cross-site' ||
      (hosted && !sameOrigin(request))) {
    return Response.json({ error: 'Cross-site submission is unavailable.' }, { status: 403 });
  }
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return Response.json({ error: 'Send application/json.' }, { status: 415 });
  }
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let body = '';
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 65536) {
      await reader.cancel();
      return Response.json({ error: 'Request body exceeds 64 KiB.' }, { status: 413 });
    }
    body += decoder.decode(value, { stream: true });
  }
  body += decoder.decode();
  return hosted ? hostedOperations(body) : forward(request, body);
}
