import { NextRequest, NextResponse } from 'next/server';
import { upstream } from '../../route';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return NextResponse.json({ error: 'Scan not found or expired.' }, { status: 404 });
    const response = await fetch(upstream(`/${encodeURIComponent(token)}/events`), { cache: 'no-store', signal: AbortSignal.timeout(25_000) });
    return new NextResponse(response.body, { status: response.status, headers: { 'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } });
  } catch {
    return NextResponse.json({ error: 'Live progress is unavailable; status polling can continue.' }, { status: 503 });
  }
}
