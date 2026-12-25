import { NextRequest, NextResponse } from 'next/server';
import { upstream } from '../../../route';

export const dynamic = 'force-dynamic';

export async function GET(_request: NextRequest, context: { params: Promise<{ token: string; filename: string }> }) {
  try {
    const { token, filename } = await context.params;
    if (!/^[A-Za-z0-9_-]{40,100}$/.test(token) || !/^[a-z0-9-]+\.(xml|txt|json|jsonld|md|html)$/.test(filename)) {
      return NextResponse.json({ error: 'File not found.' }, { status: 404 });
    }
    const response = await fetch(upstream(`/${encodeURIComponent(token)}/files/${encodeURIComponent(filename)}`), { cache: 'no-store', signal: AbortSignal.timeout(12_000) });
    return new NextResponse(response.body, { status: response.status, headers: {
      'Content-Type': response.headers.get('content-type') ?? 'application/octet-stream',
      'Content-Disposition': response.headers.get('content-disposition') ?? '', 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Download is temporarily unavailable.' }, { status: 503 });
  }
}
