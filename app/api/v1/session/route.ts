import { NextResponse } from 'next/server';
import { hostedConfig, sameOrigin, sessionCookie, sessionToken, supabaseFetch } from '../../../supabase-server';

export async function POST(request: Request) {
  const origin = sameOrigin(request);
  if (!origin) return new Response('Forbidden', { status: 403 });
  const response = (status: string) => NextResponse.redirect(new URL('/sign-in?status=' + status, origin), 303);
  if (!hostedConfig()) return response('unavailable');
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    return new Response('Unsupported content type', { status: 415 });
  }
  const size = Number(request.headers.get('content-length'));
  if (!size || size > 8192) return new Response('Invalid body size', { status: 413 });
  try {
    const form = await request.formData();
    if (form.get('action') === 'sign-out') {
      const token = await sessionToken();
      if (token) await supabaseFetch('/auth/v1/logout?scope=local', { method: 'POST' }, token).catch(() => undefined);
      const result = response('signed-out');
      result.cookies.delete(sessionCookie);
      return result;
    }
    const email = form.get('email');
    const password = form.get('password');
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return response('invalid');
    }
    const upstream = await supabaseFetch('/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    if (!upstream.ok) return response(upstream.status < 500 && upstream.status !== 429 ? 'invalid' : 'unavailable');
    const { access_token, expires_in } = await upstream.json();
    if (typeof access_token !== 'string' || !Number.isInteger(expires_in) || expires_in <= 0) {
      return response('unavailable');
    }
    const result = NextResponse.redirect(new URL('/#requests', origin), 303);
    result.cookies.set(sessionCookie, access_token, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: expires_in,
    });
    return result;
  } catch {
    return response('unavailable');
  }
}
