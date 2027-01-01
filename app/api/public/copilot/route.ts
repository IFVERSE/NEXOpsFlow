import { NextRequest, NextResponse } from 'next/server';
import { signedVisitorIpHeaders } from '@/lib/public-client-ip';
import { workerUrl } from '@/lib/worker-url';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const MAX_BODY_BYTES = 65_536;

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
  if (origin && !sameOrigin(request, origin)) {
    return NextResponse.json({ error: 'Request origin was rejected.' }, { status: 403 });
  }
  try {
    const declaredLength = Number(request.headers.get('content-length') ?? 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Copilot request is too large.' }, { status: 413 });
    }
    if (!request.body) return NextResponse.json({ error: 'Copilot request body is missing.' }, { status: 400 });
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return NextResponse.json({ error: 'Copilot request is too large.' }, { status: 413 });
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const raw = new TextDecoder().decode(bytes);
    let payload: unknown;
    try { payload = JSON.parse(raw); }
    catch { return NextResponse.json({ error: 'Copilot request must be valid JSON.' }, { status: 400 }); }
    const upstream = await fetch(workerUrl('/copilot/public/chat'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...signedVisitorIpHeaders(request) },
      body: JSON.stringify(payload), cache: 'no-store', signal: AbortSignal.timeout(35_000),
    });
    return new NextResponse(upstream.body, { status: upstream.status, headers: {
      'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    } });
  } catch (error) {
    console.warn('Public Copilot upstream is unavailable', error instanceof Error ? error.name : 'UnknownError');
    return NextResponse.json({ provider: 'unavailable', error: 'Copilot is temporarily unavailable. Please retry.' },
      { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' } });
  }
}
