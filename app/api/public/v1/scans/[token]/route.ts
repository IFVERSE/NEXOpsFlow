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
