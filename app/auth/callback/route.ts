import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { serverSupabaseConfig } from '@/utils/supabase/config';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const flowId = request.nextUrl.searchParams.get('sb_flow_id');
  const origin = request.nextUrl.origin;
  if (!code || code.length > 512 || !serverSupabaseConfig()) {
    return NextResponse.redirect(new URL('/sign-in?status=expired', origin));
  }
  try {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore, true);
    const { data, error } = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
    if (error || !data.user) return NextResponse.redirect(new URL('/sign-in?status=expired', origin));
    return NextResponse.redirect(new URL('/workspace', origin), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.redirect(new URL('/sign-in?status=unavailable', origin));
  }
}
