import createIntlMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_MARKER_COOKIE } from './lib/session';
import { AREA_HEADER, isAdminPath, isAppLocale, isUnprefixedPath, LOCALE_COOKIE, localizePath, routing, stripLocale } from './i18n/routing';

const intl = createIntlMiddleware(routing);

/**
 * Two jobs:
 * 1. Public pages: pick the language (URL prefix → saved cookie → browser language) and route to app/[locale].
 * 2. Dashboard and admin: send visitors without the session marker to sign in before any HTML is served.
 *    Admin requests are tagged so they always render in English (the language choice is for customers).
 *    This is a convenience, not security – every API call is authenticated by the API itself.
 */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  // The dashboard and admin have no language prefix. A prefixed address (an old link, /am/dashboard)
  // would otherwise 404, so send it to the real page and keep the language it asked for.
  const prefix = pathname.split('/')[1];
  if (isAppLocale(prefix) && isUnprefixedPath(stripLocale(pathname))) {
    const url = req.nextUrl.clone();
    url.pathname = stripLocale(pathname);
    const res = NextResponse.redirect(url);
    const { maxAge, sameSite } = routing.localeCookie as { maxAge: number; sameSite: 'lax' };
    res.cookies.set(LOCALE_COOKIE, prefix, { path: '/', maxAge, sameSite });
    return res;
  }

  if (isUnprefixedPath(pathname)) {
    if (req.cookies.has(SESSION_MARKER_COOKIE)) {
      if (!isAdminPath(pathname)) return NextResponse.next();
      // The admin workspace is English-only: tell i18n/request.ts (the header never reaches the browser).
      const headers = new Headers(req.headers);
      headers.set(AREA_HEADER, 'admin');
      return NextResponse.next({ request: { headers } });
    }
    const saved = req.cookies.get(LOCALE_COOKIE)?.value;
    const url = req.nextUrl.clone();
    url.pathname = localizePath('/login', isAppLocale(saved) ? saved : routing.defaultLocale);
    url.search = '';
    url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }

  return intl(req);
}

// Everything except the API proxy, Next.js internals and files with an extension (icons, images, fonts).
export const config = { matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'] };
