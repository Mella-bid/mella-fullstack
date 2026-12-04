import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const isProd = process.env.NODE_ENV === 'production';
// Where the Next.js server reaches the API. In Docker this is the backend service name.
const backend = (process.env.BACKEND_INTERNAL_URL ?? 'http://127.0.0.1:4000').replace(/\/$/, '');

/**
 * The browser only ever talks to this origin. /api/v1/* is proxied to the NestJS API, so the
 * auth cookies are first-party (SameSite=Lax works, no CORS in the browser, no tokens in JS).
 */
const csp = [
  "default-src 'self'",
  // telegram.org: Telegram's Mini App script, loaded only when the site is opened inside Telegram.
  `script-src 'self' 'unsafe-inline' https://telegram.org${isProd ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  // res.cloudinary.com: auction photos when the API stores them on Cloudinary (it redirects to signed URLs).
  "img-src 'self' data: blob: https://res.cloudinary.com",
  "font-src 'self' data:",
  "connect-src 'self'",
  // Telegram's phone and desktop apps open the Mini App directly, not in a frame, so this stays 'none'
  // (Telegram Web, which frames sites, is deliberately not supported yet).
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // Server components (the landing page) fetch public data straight from the API at request time.
  // Inlined at build so the standalone runtime image does not need the variable.
  env: { MELLA_BACKEND_URL: backend },
  reactStrictMode: true,
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${backend}/api/v1/:path*` }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          ...(isProd ? [{ key: 'Content-Security-Policy', value: csp }] : []),
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
