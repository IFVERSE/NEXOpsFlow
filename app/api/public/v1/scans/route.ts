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
  if (origin && origin !== request.nextUrl.origin) return NextResponse.json({ error: 'Request origin was rejected.' }, { status: 403 });
  try {
    const payload = await request.json();
    const response = await fetch(upstream(), { method: 'POST', headers: { 'Content-Type': 'application/json',
      ...(request.headers.get('x-forwarded-for') ? { 'X-Forwarded-For': request.headers.get('x-forwarded-for')! } : {}) },
      body: JSON.stringify(payload), cache: 'no-store', signal: AbortSignal.timeout(12_000) });
    return new NextResponse(response.body, { status: response.status, headers: {
      'Content-Type': response.headers.get('content-type') ?? 'application/json', 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'The scan engine is waking up. Try again in a moment.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export { upstream };
