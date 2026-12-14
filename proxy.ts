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
  // Refresh auth cookies for page and API requests, including the Studio home.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|assets/).*)'],
};
