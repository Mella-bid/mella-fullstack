export interface AppConfig {
  nodeEnv: string;
  isProd: boolean;
  isTest: boolean;
  port: number;
  databaseUrl: string;
  jwtAccessSecret: string;
  accessTokenTtlSeconds: number;
  rememberSessionDays: number;
  defaultSessionHours: number;
  corsOrigins: string[];
  cookieDomain?: string;
  cookieSecure: boolean;
  cookieSameSite: 'lax' | 'strict' | 'none';
  trustProxy: number;
  uploadDir: string;
  /**
   * Where auction photos are stored. Unset: on the local disk under uploadDir (development, Docker).
   * Set (cloudinary://API_KEY:API_SECRET@CLOUD_NAME): Cloudinary, for hosts without a persistent disk.
   */
  cloudinaryUrl?: string;
  /** Bot token from @BotFather. Needed to check Telegram Mini App sign-in and linking; unset turns them off. */
  telegramBotToken?: string;
  /**
   * Public https address of POST /api/v1/telegram/webhook. Set: the API asks Telegram to send the bot's
   * messages there when it starts ("Connect Telegram"). Leave unset locally, or a dev machine using the
   * live bot token would take the bot's messages away from the real site.
   */
  telegramWebhookUrl?: string;
  /** Brevo API key and sender address. Both unset: no email is sent, and verification is not required. */
  email?: { apiKey: string; from: string };
  avatarMaxBytes: number;
  loginMaxAttempts: number;
  loginLockMinutes: number;
  /** Wrong passwords from all addresses together before the whole account is locked. */
  loginAccountMaxAttempts: number;
  /** Requests a minute per route: per user when signed in, per IP otherwise. */
  throttleLimit: number;
  /** Requests a minute per route and IP for public read-only pages (catalogue, auction pages, bid lists). */
  throttlePublicReadLimit: number;
  /** Ceiling per route and IP for sign-in style routes, shared by every account behind that IP. */
  throttleAuthIpLimit: number;
  /** Staff sessions: hard maximum lifetime and idle timeout. */
  adminSessionHours: number;
  adminIdleMinutes: number;
  /** How long a password re-confirmation unlocks sensitive admin actions. */
  reauthWindowMinutes: number;
  auctionImageMaxBytes: number;
  /** Telebirr transfers older than this are flagged as suspicious when submitted. */
  paymentMaxAgeDays: number;
  /**
   * Chapa online payments. Unset (no secret key): the "Pay online" option is off and only manual
   * Telebirr is offered. A live key is refused unless CHAPA_ALLOW_LIVE=true.
   */
  chapa?: ChapaConfig;
}

export interface ChapaConfig {
  secretKey: string;
  /** Secret hash set in Chapa's dashboard (Settings → Webhooks); signs webhook calls. Unset: webhooks are ignored. */
  webhookSecret?: string;
  baseUrl: string;
  /** Where the browser returns after checkout (the Mella website). Chapa only accepts https; an http address is left out. */
  appUrl: string;
  /** This API's public address, for Chapa's callback. Unset: no callback (fine locally; the return page confirms). */
  publicApiUrl?: string;
  testMode: boolean;
  /** An unpaid checkout is given up (EXPIRED) after this many minutes. */
  checkoutMinutes: number;
  /** Pause between two refunds the queue sends to Chapa, in milliseconds (1000 = one a second). */
  refundIntervalMs: number;
}

export const CONFIG = 'MELLA_CONFIG';

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : d;
};

export function loadConfiguration(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const isProd = nodeEnv === 'production';
  const secret = env.JWT_ACCESS_SECRET ?? '';
  const problems: string[] = [];

  if (!env.DATABASE_URL) problems.push('DATABASE_URL is required');
  if (secret.length < 32) problems.push('JWT_ACCESS_SECRET must be at least 32 characters');
  if (isProd && /change-?me|example|placeholder/i.test(secret)) {
    problems.push('JWT_ACCESS_SECRET still looks like a placeholder – generate a real one');
  }
  const cloudinaryUrl = env.CLOUDINARY_URL?.trim() || undefined;
  if (cloudinaryUrl && !CLOUDINARY_URL_RE.test(cloudinaryUrl)) {
    problems.push('CLOUDINARY_URL must look like cloudinary://API_KEY:API_SECRET@CLOUD_NAME (copy it from the Cloudinary dashboard)');
  }
  const brevoKey = env.BREVO_API_KEY?.trim();
  const emailFrom = env.EMAIL_FROM?.trim();
  const telegramBotToken = env.TELEGRAM_BOT_TOKEN?.trim() || undefined;
  if (telegramBotToken && !/^\d{5,15}:[A-Za-z0-9_-]{30,}$/.test(telegramBotToken)) {
    problems.push('TELEGRAM_BOT_TOKEN does not look like a bot token from @BotFather (123456789:ABC…)');
  }
  const telegramWebhookUrl = env.TELEGRAM_WEBHOOK_URL?.trim() || undefined;
  if (telegramWebhookUrl && !/^https:\/\/[^\s/]+\/\S*telegram\/webhook$/.test(telegramWebhookUrl)) {
    problems.push('TELEGRAM_WEBHOOK_URL must be the https address of the API ending in /api/v1/telegram/webhook');
  }
  const chapaKey = env.CHAPA_SECRET_KEY?.trim() || undefined;
  if (chapaKey && !/^CHAPA_(TEST|LIVE)_[A-Za-z0-9_]{10,}$/.test(chapaKey)) {
    problems.push('CHAPA_SECRET_KEY does not look like a Chapa private key (CHAPA_TEST_… or CHAPA_LIVE_…, from dashboard.chapa.global → Settings → API)');
  }
  if (chapaKey && !chapaKey.startsWith('CHAPA_TEST_') && env.CHAPA_ALLOW_LIVE !== 'true') {
    problems.push('CHAPA_SECRET_KEY is a LIVE key. Set CHAPA_ALLOW_LIVE=true to take real payments, or use a CHAPA_TEST_ key');
  }
  if (problems.length) {
    throw new Error(`Invalid environment configuration:\n - ${problems.join('\n - ')}`);
  }

  const corsOrigins = (env.CORS_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const sameSite = (env.COOKIE_SAMESITE ?? 'lax') as 'lax' | 'strict' | 'none';
  return {
    nodeEnv,
    isProd,
    isTest: nodeEnv === 'test',
    port: num(env.PORT, 4000),
    databaseUrl: env.DATABASE_URL!,
    jwtAccessSecret: secret,
    accessTokenTtlSeconds: num(env.ACCESS_TOKEN_TTL_SECONDS, 900),
    rememberSessionDays: num(env.REMEMBER_SESSION_DAYS, 30),
    defaultSessionHours: num(env.DEFAULT_SESSION_HOURS, 24),
    corsOrigins,
    cookieDomain: env.COOKIE_DOMAIN || undefined,
    cookieSecure: env.COOKIE_SECURE !== undefined && env.COOKIE_SECURE !== '' ? env.COOKIE_SECURE === 'true' : isProd,
    cookieSameSite: sameSite,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    uploadDir: env.UPLOAD_DIR ?? './uploads',
    cloudinaryUrl,
    telegramBotToken,
    telegramWebhookUrl,
    email: brevoKey && emailFrom ? { apiKey: brevoKey, from: emailFrom } : undefined,
    avatarMaxBytes: num(env.AVATAR_MAX_BYTES, 2 * 1024 * 1024),
    loginMaxAttempts: num(env.LOGIN_MAX_ATTEMPTS, 5),
    loginLockMinutes: num(env.LOGIN_LOCK_MINUTES, 15),
    loginAccountMaxAttempts: num(env.LOGIN_ACCOUNT_MAX_ATTEMPTS, 50),
    throttleLimit: num(env.THROTTLE_LIMIT, 120),
    throttlePublicReadLimit: num(env.THROTTLE_PUBLIC_READ_LIMIT, 600),
    throttleAuthIpLimit: num(env.THROTTLE_AUTH_IP_LIMIT, 100),
    adminSessionHours: num(env.ADMIN_SESSION_HOURS, 8),
    adminIdleMinutes: num(env.ADMIN_IDLE_MINUTES, 30),
    reauthWindowMinutes: num(env.REAUTH_WINDOW_MINUTES, 10),
    auctionImageMaxBytes: num(env.AUCTION_IMAGE_MAX_BYTES, 5 * 1024 * 1024),
    paymentMaxAgeDays: num(env.PAYMENT_MAX_AGE_DAYS, 14),
    chapa: chapaKey
      ? {
          secretKey: chapaKey,
          webhookSecret: env.CHAPA_WEBHOOK_SECRET?.trim() || undefined,
          baseUrl: (env.CHAPA_BASE_URL?.trim() || 'https://api.chapa.global').replace(/\/$/, ''),
          appUrl: (env.APP_URL?.trim() || corsOrigins[0] || 'http://localhost:3000').replace(/\/$/, ''),
          publicApiUrl: env.PUBLIC_API_URL?.trim().replace(/\/$/, '') || undefined,
          testMode: chapaKey.startsWith('CHAPA_TEST_'),
          checkoutMinutes: num(env.CHAPA_CHECKOUT_MINUTES, 60),
          refundIntervalMs: Math.max(0, num(env.CHAPA_REFUND_INTERVAL_MS, 1000)),
        }
      : undefined,
  };
}

export const CLOUDINARY_URL_RE = /^cloudinary:\/\/[^:@/\s]+:[^@/\s]+@[A-Za-z0-9_-]+$/;

/** TRUST_PROXY = number of reverse-proxy hops to trust ("true" is treated as 1, unset/"false" as 0). */
function parseTrustProxy(raw: string | undefined): number {
  if (!raw || raw === 'false') return 0;
  if (raw === 'true') return 1;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 10 ? n : 0;
}
