import { NextRequest, NextResponse } from 'next/server';
import { signedVisitorIpHeaders } from '@/lib/public-client-ip';

export const dynamic = 'force-dynamic';

function upstream(path = '') {
  const base = process.env.NEXOPS_WORKER_URL;
  if (!base) throw new Error('Scanner service is unavailable.');
  const url = new URL(`/api/public/v1/scans${path}`, base);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
    throw new Error('Scanner service URL must use HTTPS.');
  }
  return url;
}

export { signedVisitorIpHeaders };

function sameOrigin(request: NextRequest, origin: string): boolean {
  try {
    const parsed = new URL(origin);
    const host = request.headers.get('host');
    const forwardedProtocol = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const protocol = forwardedProtocol || request.nextUrl.protocol.slice(0, -1);
    return Boolean(host && parsed.host.toLowerCase() === host.toLowerCase() && parsed.protocol === `${protocol}:`);
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin && !sameOrigin(request, origin)) return NextResponse.json({ error: 'Request origin was rejected.' }, { status: 403 });
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 98_304) {
      return NextResponse.json({ error: 'Scan request is too large.' }, { status: 413 });
    }
    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Scan request must be valid JSON.' }, { status: 400 });
    }
    const response = await fetch(upstream(), { method: 'POST', headers: { 'Content-Type': 'application/json',
      ...signedVisitorIpHeaders(request) },
      body: JSON.stringify(payload), cache: 'no-store', signal: AbortSignal.timeout(12_000) });
    return new NextResponse(response.body, { status: response.status, headers: {
      'Content-Type': response.headers.get('content-type') ?? 'application/json', 'Cache-Control': 'no-store' } });
  } catch (error) {
    // Do not log request bodies, target URLs, proof challenges, or client headers.
    console.warn('Public scan upstream is unavailable', error instanceof Error ? error.name : 'UnknownError');
    return NextResponse.json({ code: 'engine_waking', error: 'The free scan engine is waking up. Your request will retry automatically.' },
      { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' } });
  }
}

export { upstream };
