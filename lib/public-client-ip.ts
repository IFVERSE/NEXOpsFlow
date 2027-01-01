import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import type { NextRequest } from 'next/server';

export function signedVisitorIpHeaders(request: NextRequest): Record<string, string> {
  const secret = process.env.NEXOPS_ANALYSIS_KEY;
  if (!secret || secret.length < 32) return {};
  const candidates = [request.headers.get('x-real-ip'), request.headers.get('x-forwarded-for')?.split(',')[0]];
  const ip = candidates.map((value) => value?.trim()).find((value): value is string => Boolean(value && isIP(value)));
  if (!ip) return {};
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = createHmac('sha256', secret).update(`${timestamp}\n${ip}`).digest('hex');
  return {
    'X-NEXOps-Client-IP': ip,
    'X-NEXOps-Client-IP-Timestamp': timestamp,
    'X-NEXOps-Client-IP-Signature': signature,
  };
}
