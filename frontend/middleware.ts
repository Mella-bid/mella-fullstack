import { NextResponse, type NextRequest } from 'next/server';

/**
 * First line of defence for the UI: send visitors without the session marker to the sign-in page
 * before any dashboard or admin HTML is served. This is a convenience, not security – every API call is
 * authenticated by the API itself, and the dashboard re-checks the session on load.
 */
export function middleware(req: NextRequest) {
  if (!req.cookies.has('mella_auth')) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    url.searchParams.set('next', req.nextUrl.pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/dashboard/:path*', '/admin/:path*'] };
