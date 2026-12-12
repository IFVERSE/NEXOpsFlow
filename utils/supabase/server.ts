import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { serverSupabaseConfig } from './config';

export const serverOptions = {
  cookieOptions: { secure: process.env.NODE_ENV === 'production' },
  global: {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, {
      ...init,
      cache: 'no-store',
      signal: init?.signal ?? AbortSignal.timeout(8000),
    }),
  },
};

export function createClient(cookieStore: Awaited<ReturnType<typeof cookies>>, writable = false) {
  const config = serverSupabaseConfig();
  if (!config) throw new Error('Supabase server configuration is missing.');
  return createServerClient(config.url, config.key, {
    ...serverOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        // Proxy handles refresh for requests rendered with a read-only cookie store.
        if (!writable) return;
        for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
      },
    },
  });
}
