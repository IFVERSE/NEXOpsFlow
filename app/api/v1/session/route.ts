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
  let report=false;
    const response = (status: string) => redirect('/sign-in?status=' + status + (report?'&returnTo=seo-report':''));
  if (localExecutionEnabled() || !serverSupabaseConfig()) return response('unavailable');
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    return new Response('Unsupported content type', { status: 415 });
  }
  const size = Number(request.headers.get('content-length'));
  if (!size || size > 8192) return new Response('Invalid body size', { status: 413 });
  try {
    const form = await request.formData();
    report=form.get('action')==='sign-in' && form.get('returnTo')==='seo-report';
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore, true);
    if (form.get('action') === 'sign-out') {
      cookieStore.delete('nexops-org');
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) return response('unavailable');
      if (cookieStore.has('nexops-session')) cookieStore.delete('nexops-session');
      return response('signed-out');
    }
    const email = form.get('email');
    const password = form.get('password');
    const submittedName = form.get('display_name');
    if (form.get('action') === 'resend') {
      if (typeof email !== 'string' || !email.trim() || email.length > 254) return redirect('/onboarding/activate?status=expired');
      const site = process.env.NODE_ENV === 'production' ? 'https://nexopsflow-frontend.onrender.com' : origin;
      const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim(),
        options: { emailRedirectTo: site + '/auth/callback?activation=1' } });
      return redirect('/onboarding/activate?status=' + (error ? 'expired' : 'resent'));
    }
    if (form.get('action') === 'sign-up' &&
      (typeof submittedName !== 'string' || !submittedName.trim() || submittedName.trim().length > 80)) {
      return redirect('/sign-up?status=mismatch');
    }
    const destination = async (userId: string, provision = true) => {
      cookieStore.delete('nexops-org');
      const { data, error } = await supabase.from('user_roles').select('role')
        .eq('user_id', userId).eq('role', 'super_admin').maybeSingle();
      if (error) return response('role-error');
      if (!data && form.get('action') === 'admin') {
        await supabase.auth.signOut({ scope: 'local' });
        return response('denied');
      }
      if (report) return redirect('/seo-review?view=report');
      if (!data) {
        const assigned = await supabase.from('workspace_members').select('workspace_id')
          .eq('user_id', userId).limit(1);
        if (assigned.error) return response('workspace-error');
        if (!assigned.data?.length && provision) {
          const { error: provisionError } = await supabase.rpc('ensure_personal_workspace');
          if (provisionError) return response('workspace-error');
        }
        if (!assigned.data?.length) return redirect('/workspace');
      }
      return redirect(data ? '/admin' : '/#requests');
    };
    const recovery = (status: string) => redirect('/reset-password?status=' + status);
    if (form.get('action') === 'forgot') {
      if (typeof email !== 'string' || !email.trim() || email.length > 254) return recovery('invalid');
      const site = process.env.NODE_ENV === 'production' ? 'https://nexopsflow-frontend.onrender.com' : origin;
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: site + '/reset-password',
      });
      return recovery(error && (!error.status || error.status >= 429) ? 'unavailable' : 'sent');
    }
    if (form.get('action') === 'reset') {
      const code = form.get('code');
      if (typeof code !== 'string' || !code || code.length > 512) return recovery('expired');
      if (typeof password !== 'string' || password.length < 12 || password.length > 256 || password !== form.get('confirm')) {
        return redirect('/reset-password?status=mismatch&code=' + encodeURIComponent(code));
      }
      const exchange = await supabase.auth.exchangeCodeForSession(code);
      if (exchange.error || !exchange.data.user) return recovery('expired');
      const updated = await supabase.auth.updateUser({ password });
      if (updated.error) {
        await supabase.auth.signOut({ scope: 'local' });
        return recovery('rejected');
      }
      return destination(exchange.data.user.id);
    }
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return response('invalid');
    }
    if (form.get('action') === 'sign-up') {
      if (email.length > 254 || password.length < 12 || password.length > 256 || password !== form.get('confirm')) {
        return redirect('/sign-up?status=mismatch');
      }
      const site = process.env.NODE_ENV === 'production' ? 'https://nexopsflow-frontend.onrender.com' : origin;
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(), password, options: {
          emailRedirectTo: site + '/auth/callback?activation=1',
          data: { display_name: String(submittedName).trim().slice(0, 80) },
        },
      });
      if (error && error.code !== 'user_already_exists') {
        return redirect('/sign-up?status=' + (error.status === 429 ? 'limit' : 'failed'));
      }
      if (data.session) {
        const { error: provisionError } = await supabase.rpc('ensure_personal_workspace');
        if (provisionError) return response('workspace-error');
        return redirect('/onboarding/activate?state=ready');
      }
      return response('verify');
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      if (error.code === 'email_not_confirmed') return response('verify');
      return response(error.status && error.status < 500 && error.status !== 429 ? 'invalid' : 'unavailable');
    }
    if (cookieStore.has('nexops-session')) cookieStore.delete('nexops-session');
    return destination(data.user.id);
  } catch {
    return response('unavailable');
  }
}
