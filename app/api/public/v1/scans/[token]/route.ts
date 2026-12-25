import { NextRequest, NextResponse } from 'next/server';
import { upstream } from '../route';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ token: string }> };

async function proxy(request: NextRequest, context: Context, suffix = '') {
  try {
    const { token } = await context.params;
    if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return NextResponse.json({ error: 'Scan not found or expired.' }, { status: 404 });
    const response = await fetch(upstream(`/${encodeURIComponent(token)}${suffix}`), { cache: 'no-store', signal: AbortSignal.timeout(25_000) });
    return new NextResponse(response.body, { status: response.status, headers: {
      'Content-Type': response.headers.get('content-type') ?? 'application/json',
      'Content-Disposition': response.headers.get('content-disposition') ?? '', 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Scan status is temporarily unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function GET(request: NextRequest, context: Context) {
  return proxy(request, context);
}

export async function POST(request: NextRequest, context: Context) {
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) return NextResponse.json({ error: 'Request origin was rejected.' }, { status: 403 });
  try {
    const { token } = await context.params;
    if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return NextResponse.json({ error: 'Scan not found or expired.' }, { status: 404 });
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 16_384) return NextResponse.json({ error: 'Approval request is too large.' }, { status: 413 });
    const response = await fetch(upstream(`/${encodeURIComponent(token)}/approve`), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: rawBody,
      cache: 'no-store', signal: AbortSignal.timeout(25_000),
    });
    return new NextResponse(response.body, { status: response.status, headers: {
      'Content-Type': response.headers.get('content-type') ?? 'application/json', 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Could not record the selected fixes. Try again shortly.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
