import { NextResponse, type NextRequest } from 'next/server';
import { localExecutionEnabled } from './utils/supabase/config';
import { updateSession } from './utils/supabase/proxy';

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === '/api/v1/operations' && localExecutionEnabled()) {
    return NextResponse.next({ request });
  }
  return updateSession(request);
}

export const config = {
  matcher: ['/', '/seo-review/:path*', '/admin/:path*', '/api/v1/operations', '/todos', '/workspace/:path*', '/tasks', '/deliverables', '/performance', '/knowledge', '/settings'],
};
