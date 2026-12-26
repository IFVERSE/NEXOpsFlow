import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { localExecutionEnabled, serverSupabaseConfig } from './config';
import { serverOptions } from './server';

export async function updateSession(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const workspace = path === '/workspace' || path.startsWith('/workspace/');
  const admin = path === '/admin' || path.startsWith('/admin/');
  const protectedPage = workspace || admin;
  const config = serverSupabaseConfig();
  let response = NextResponse.next({ request });
  const unavailable = () => new NextResponse('Authentication unavailable', { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
  if (localExecutionEnabled()) return response;
  if (!config) return protectedPage ? unavailable() : response;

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
  try {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (!protectedPage) return response;
    if (error && (!error.status || error.status >= 500 || error.status === 429)) return unavailable();
    if (error || !user) {
      const url = request.nextUrl.clone();
      url.pathname = '/sign-in';
      url.search = '';
      url.searchParams.set('next', path + request.nextUrl.search);
      const redirect = NextResponse.redirect(url);
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      redirect.headers.set('Cache-Control', 'private, no-store');
      return redirect;
    }
    if (admin) {
      const { data: role, error: roleError } = await supabase.from('user_roles')
        .select('role').eq('user_id', user.id).eq('role', 'super_admin').maybeSingle();
      if (roleError) return unavailable();
      if (!role) {
        const redirect = NextResponse.redirect(new URL('/workspace', request.url));
        for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
        redirect.headers.set('Cache-Control', 'private, no-store');
        return redirect;
      }
    }
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch {
    return protectedPage ? unavailable() : response;
  }
}
