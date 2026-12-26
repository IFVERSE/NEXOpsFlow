import { NextRequest, NextResponse } from 'next/server';
import { signedVisitorIpHeaders, upstream } from '../route';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const response = await fetch(upstream('/challenge'), {
      headers: signedVisitorIpHeaders(request),
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });
    return new NextResponse(response.body, { status: response.status, headers: {
      'Content-Type': response.headers.get('content-type') ?? 'application/json',
      'Cache-Control': 'no-store',
    } });
  } catch {
    return NextResponse.json({ error: 'The scan security check is waking up. Try again shortly.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
