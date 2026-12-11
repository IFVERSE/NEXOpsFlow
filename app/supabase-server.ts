import { cookies } from 'next/headers';

export const sessionCookie = 'nexops-session';

export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (!origin || (site && site !== 'same-origin')) return null;
  try {
    const url = new URL(origin);
    if (url.origin === origin && ['http:', 'https:'].includes(url.protocol) &&
        url.host === request.headers.get('host')) return origin;
  } catch {
    return null;
  }
  return null;
}

export function hostedConfig() {
  const { NEXOPS_SUPABASE_URL: url, NEXOPS_SUPABASE_PUBLISHABLE_KEY: key, NEXOPS_ORGANIZATION_ID: organizationId } = process.env;
  if (!url || !key || !organizationId) return null;
  return { url: url.replace(/\/$/, ''), key, organizationId };
}

export async function supabaseFetch(path: string, init?: RequestInit, token?: string) {
  const config = hostedConfig();
  if (!config) throw new Error('Supabase is unavailable.');
  const headers = new Headers(init?.headers);
  headers.set('apikey', config.key);
  if (token) headers.set('Authorization', 'Bearer ' + token);
  return fetch(config.url + path, { ...init, headers, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) });
}

export async function sessionToken() {
  return (await cookies()).get(sessionCookie)?.value;
}
