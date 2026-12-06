import { applyDecorators, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  InjectThrottlerOptions, InjectThrottlerStorage, normalizeIp, Throttle, ThrottlerGuard,
  ThrottlerModuleOptions, ThrottlerStorage,
} from '@nestjs/throttler';
import { createHash } from 'crypto';
import { IS_PUBLIC } from './decorators';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '../auth/cookies';

/*
 * Why the limiter does not simply count per IP address:
 * many real customers share one public IP (mobile carrier NAT, office Wi-Fi, a proxy hop the
 * API cannot see past). Counting per IP would turn a busy auction into "Too many requests" for
 * everyone behind that address, bids included. So:
 *   - signed-in requests are counted per user account,
 *   - public read-only requests (catalogue, auction pages, bid lists) get a much higher per-IP limit,
 *   - sign-in style routes are counted per account + IP, under a shared per-IP ceiling.
 */

export const AUTH_IP_THROTTLER = 'auth-ip';
const AUTH_IP_LIMIT = 'mella:authIpLimit';
const TTL = 60_000;

const hash = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 32);
const ipOf = (req: Record<string, any>, ipv6SubnetPrefix?: number) => normalizeIp(String(req.ip ?? ''), ipv6SubnetPrefix);

/** "user:<id>" when the request carries a valid access token, else "ip:<address>". */
export function userOrIpTracker(req: Record<string, any>, verify: (token: string) => { sub?: unknown }, ipv6SubnetPrefix?: number): string {
  const token = req.cookies?.[ACCESS_COOKIE];
  if (typeof token === 'string' && token) {
    try {
      // Signature and expiry are checked, so a client cannot invent user ids to dodge the limit.
      const { sub } = verify(token);
      if (typeof sub === 'string' && sub) return `user:${sub}`;
    } catch {
      // Expired or forged token: fall back to the IP address.
    }
  }
  return `ip:${ipOf(req, ipv6SubnetPrefix)}`;
}

/** The Telegram user id inside Mini App init data (not verified here: the per-IP ceiling still applies). */
function telegramUserId(initData: string): string | undefined {
  try {
    const user = new URLSearchParams(initData).get('user');
    const id = user ? (JSON.parse(user) as { id?: unknown }).id : undefined;
    return typeof id === 'number' || typeof id === 'string' ? `tg:${id}` : undefined;
  } catch {
    return undefined;
  }
}

/** Which account a sign-in style request is about: identifier, email, Telegram user or refresh token. */
export function accountKey(req: Record<string, any>): string | undefined {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : undefined);
  const key =
    text(body.identifier) ??
    text(body.email) ??
    (typeof body.initData === 'string' ? telegramUserId(body.initData) : undefined) ??
    (typeof req.cookies?.[REFRESH_COOKIE] === 'string' && req.cookies[REFRESH_COOKIE] ? `rt:${req.cookies[REFRESH_COOKIE]}` : undefined);
  return key ? hash(key) : undefined;
}

/** "acct:<ip>:<account hash>", or the IP alone when the request names no account. */
export function accountIpTracker(req: Record<string, any>): string {
  const account = accountKey(req);
  return account ? `acct:${ipOf(req)}:${account}` : `ip:${ipOf(req)}`;
}

export function ipTracker(req: Record<string, any>): string {
  return `ip:${ipOf(req)}`;
}

const meta = <T>(context: ExecutionContext, key: string): T | undefined =>
  Reflect.getMetadata(key, context.getHandler()) ?? Reflect.getMetadata(key, context.getClass());

/** Public GET routes: the catalogue, auction pages and bid lists that live auctions poll. */
export function isPublicRead(context: ExecutionContext): boolean {
  return context.switchToHttp().getRequest().method === 'GET' && meta<boolean>(context, IS_PUBLIC) === true;
}

/** The per-IP ceiling a sign-in style route set with @AuthRateLimit, or undefined on other routes. */
export function authIpLimitOf(context: ExecutionContext): number | true | undefined {
  return meta<number | true>(context, AUTH_IP_LIMIT);
}

/**
 * For sign-in style routes (login, register, password reset, Telegram sign-in, refresh):
 * `perAccount` attempts a minute for each account from one IP, and at most `perIp` a minute
 * from one IP in total (defaults to THROTTLE_AUTH_IP_LIMIT). The account lockout in AuthService
 * still applies on top.
 */
export function AuthRateLimit(opts: { perAccount: number; perIp?: number }) {
  return applyDecorators(
    SetMetadata(AUTH_IP_LIMIT, opts.perIp ?? true),
    Throttle({ default: { limit: opts.perAccount, ttl: TTL, getTracker: accountIpTracker } }),
  );
}

/** The throttler setup for the app: see the note at the top of this file. */
export function throttlerOptions(c: {
  isTest: boolean; throttleLimit: number; throttlePublicReadLimit: number; throttleAuthIpLimit: number;
}): ThrottlerModuleOptions {
  return {
    throttlers: [
      {
        name: 'default',
        ttl: TTL,
        limit: (context) => (isPublicRead(context) ? c.throttlePublicReadLimit : c.throttleLimit),
      },
      {
        name: AUTH_IP_THROTTLER,
        ttl: TTL,
        limit: (context) => {
          const limit = authIpLimitOf(context);
          return typeof limit === 'number' ? limit : c.throttleAuthIpLimit;
        },
        getTracker: ipTracker,
        // A named throttler's skipIf replaces the shared one, so the test switch is repeated here.
        skipIf: (context) => c.isTest || authIpLimitOf(context) === undefined,
      },
    ],
    skipIf: () => c.isTest, // tests exercise the lockout instead of the limiter
  };
}

/** ThrottlerGuard that counts signed-in requests per user instead of per IP. */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storage: ThrottlerStorage,
    reflector: Reflector,
    private readonly jwt: JwtService,
  ) {
    super(options, storage, reflector);
  }

  protected async getTracker(req: Record<string, any>): Promise<string> {
    return userOrIpTracker(req, (token) => this.jwt.verify(token), this.ipv6SubnetPrefix);
  }
}
