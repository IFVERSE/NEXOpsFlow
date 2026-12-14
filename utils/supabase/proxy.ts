import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { serverSupabaseConfig } from './config';
import { serverOptions } from './server';

export async function updateSession(request: NextRequest) {
  const config = serverSupabaseConfig();
  let response = NextResponse.next({ request });
  if (!config) {
    return response;
  }

  const supabase = createServerClient(config.url, config.key, {
    ...serverOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, cacheHeaders) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        const previousCookies = response.cookies.getAll();
        response = NextResponse.next({ request });
        for (const cookie of previousCookies) response.cookies.set(cookie);
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(cacheHeaders ?? {})) response.headers.set(name, value);
        response.headers.set('Cache-Control', 'private, no-store');
      },
    },
  });

  // Verify the current identity and refresh expired Supabase cookies.
  await supabase.auth.getUser().catch(() => undefined);
  return response;
}
