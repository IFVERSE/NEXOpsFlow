import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { sameOrigin } from '../../../supabase-server';
import { localExecutionEnabled, serverSupabaseConfig } from '../../../../utils/supabase/config';
import { createClient } from '../../../../utils/supabase/server';

export async function POST(request: Request) {
  const origin = sameOrigin(request);
  if (!origin) return new Response('Forbidden', { status: 403 });
  const redirect = (path: string) => NextResponse.redirect(new URL(path, origin), {
    status: 303, headers: { 'Cache-Control': 'private, no-store' },
  });
  const response = (status: string) => redirect('/sign-in?status=' + status);
  if (localExecutionEnabled() || !serverSupabaseConfig()) return response('unavailable');
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    return new Response('Unsupported content type', { status: 415 });
  }
  const size = Number(request.headers.get('content-length'));
  if (!size || size > 8192) return new Response('Invalid body size', { status: 413 });
  try {
    const form = await request.formData();
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore, true);
    if (form.get('action') === 'sign-out') {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) return response('unavailable');
      if (cookieStore.has('nexops-session')) cookieStore.delete('nexops-session');
      return response('signed-out');
    }
    const email = form.get('email');
    const password = form.get('password');
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return response('invalid');
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      return response(error.status && error.status < 500 && error.status !== 429 ? 'invalid' : 'unavailable');
    }
    if (cookieStore.has('nexops-session')) cookieStore.delete('nexops-session');
    return redirect('/#requests');
  } catch {
    return response('unavailable');
  }
}
