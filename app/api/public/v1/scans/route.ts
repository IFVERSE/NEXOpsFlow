import { NextRequest, NextResponse } from 'next/server';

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

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0].trim();
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  const host = forwardedHost || request.headers.get('host');
  const protocol = forwardedProto || new URL(request.url).protocol.slice(0, -1);
  const requestOrigin = host ? `${protocol}://${host}` : new URL(request.url).origin;
  if (origin && origin !== requestOrigin) return NextResponse.json({ error: 'Request origin was rejected.' }, { status: 403 });
  try {
    const payload = await request.json();
    const response = await fetch(upstream(), { method: 'POST', headers: { 'Content-Type': 'application/json',
      ...(request.headers.get('x-forwarded-for') ? { 'X-Forwarded-For': request.headers.get('x-forwarded-for')! } : {}) },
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
