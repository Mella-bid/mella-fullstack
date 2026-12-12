import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Telegram Mini App "init data": a URL-encoded note Telegram gives the Mini App when it opens, saying who
 * the user is. Telegram signs it with a key derived from the bot token, so only Telegram can produce a valid
 * one: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 *
 * It contains the user's Telegram id, name, username and language, never their password, messages or phone.
 */
export interface TelegramIdentity {
  /** Permanent numeric Telegram user id, as a string (it can exceed JavaScript's safe integers in future). */
  id: string;
  /** Current @username (lower case), if they have one. Usernames can change: never use them as the key. */
  username: string | null;
  firstName: string;
  lastName: string | null;
  authDate: Date;
}

export type TelegramInitDataProblem = 'MISSING' | 'BAD_SIGNATURE' | 'EXPIRED' | 'NO_USER';

export class TelegramInitDataError extends Error {
  constructor(readonly problem: TelegramInitDataProblem) { super(`Telegram data rejected: ${problem}`); }
}

/** The data-check string Telegram signs: every field except `hash`, sorted by name, as `key=value` lines. */
export function dataCheckString(params: URLSearchParams): string {
  return [...params.entries()].filter(([k]) => k !== 'hash').sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n');
}

/** HMAC-SHA256 as Telegram defines it: secret = HMAC("WebAppData", botToken); hash = HMAC(secret, data). */
export function signInitData(data: string, botToken: string): string {
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  return createHmac('sha256', secret).update(data).digest('hex');
}

/**
 * Checks the signature and age of init data and returns who it describes.
 * `maxAgeSeconds` bounds replay of an old note (Telegram renews it each time the Mini App opens).
 */
/**
 * Checks a Telegram-signed, URL-encoded string (Mini App init data, or the contact a user shares with
 * WebApp.requestContact): the HMAC signature and its age. Returns the fields for the caller to read.
 */
export function verifyTelegramSigned(data: string, botToken: string, maxAgeSeconds = 3600, now = Date.now()): { params: URLSearchParams; authDate: number } {
  if (!data || data.length > 4096) throw new TelegramInitDataError('MISSING');
  const params = new URLSearchParams(data);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) throw new TelegramInitDataError('MISSING');

  const expected = Buffer.from(signInitData(dataCheckString(params), botToken), 'hex');
  const given = Buffer.from(hash.toLowerCase(), 'hex');
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw new TelegramInitDataError('BAD_SIGNATURE');

  const authDate = Number(params.get('auth_date'));
  if (!Number.isFinite(authDate) || authDate <= 0) throw new TelegramInitDataError('MISSING');
  const ageSeconds = now / 1000 - authDate;
  if (ageSeconds > maxAgeSeconds || ageSeconds < -300) throw new TelegramInitDataError('EXPIRED');
  return { params, authDate };
}

export function verifyTelegramInitData(initData: string, botToken: string, maxAgeSeconds = 3600, now = Date.now()): TelegramIdentity {
  const { params, authDate } = verifyTelegramSigned(initData, botToken, maxAgeSeconds, now);

  let user: { id?: number | string; username?: string; first_name?: string; last_name?: string };
  try { user = JSON.parse(params.get('user') ?? ''); } catch { throw new TelegramInitDataError('NO_USER'); }
  if (!user || (typeof user.id !== 'number' && typeof user.id !== 'string') || !/^\d{1,20}$/.test(String(user.id))) {
    throw new TelegramInitDataError('NO_USER');
  }
  return {
    id: String(user.id),
    username: typeof user.username === 'string' && user.username ? user.username.toLowerCase() : null,
    firstName: String(user.first_name ?? '').slice(0, 80),
    lastName: user.last_name ? String(user.last_name).slice(0, 80) : null,
    authDate: new Date(authDate * 1000),
  };
}

/**
 * Verifies init data with the configured bot token and turns every failure into a clear API error.
 * `status` lets sign-in answer 401 and signed-in actions (linking) answer 400.
 */
export function telegramIdentityOrThrow(
  botToken: string | undefined, initData: string, status: 400 | 401 = 401, maxAgeSeconds = 3600,
): TelegramIdentity {
  if (!botToken) {
    throw new ServiceUnavailableException({ message: 'Telegram sign-in is not set up yet.', code: 'TELEGRAM_NOT_CONFIGURED' });
  }
  try {
    return verifyTelegramInitData(initData, botToken, maxAgeSeconds);
  } catch (e) {
    if (!(e instanceof TelegramInitDataError)) throw e;
    const expired = e.problem === 'EXPIRED';
    throw new HttpException({
      message: expired
        ? 'Your Telegram session is too old. Close Mella in Telegram and open it again.'
        : 'We could not confirm your Telegram account. Close Mella in Telegram and open it again.',
      code: expired ? 'TELEGRAM_EXPIRED' : 'TELEGRAM_INVALID',
    }, status);
  }
}

/**
 * One-tap sign-in accepts init data for this long only: a copy that leaks (a log, a screenshot) stops working
 * soon. Linking and registration keep the hour, since filling in a form can take a while.
 */
export const TELEGRAM_SIGN_IN_MAX_AGE_SECONDS = 15 * 60;

/** A phone number a user shared from Telegram ("Share my phone number"), as Telegram signed it. */
export interface TelegramContact { userId: string; phone: string }

/**
 * Verifies the signed contact from WebApp.requestContact. Telegram only lets people share their OWN
 * number this way, and signs it like init data; the user id in it must match the Mini App user.
 */
export function verifyTelegramContact(data: string, botToken: string, maxAgeSeconds = 3600, now = Date.now()): TelegramContact {
  const { params } = verifyTelegramSigned(data, botToken, maxAgeSeconds, now);
  let contact: { phone_number?: string; user_id?: number | string };
  try { contact = JSON.parse(params.get('contact') ?? ''); } catch { throw new TelegramInitDataError('NO_USER'); }
  const digits = String(contact?.phone_number ?? '').replace(/\D/g, '');
  if (!contact || !/^\d{1,20}$/.test(String(contact.user_id ?? '')) || digits.length < 8 || digits.length > 15) throw new TelegramInitDataError('NO_USER');
  return { userId: String(contact.user_id), phone: `+${digits}` };
}

/** Like telegramIdentityOrThrow, for a shared contact (answers 400: it comes with a form). */
export function telegramContactOrThrow(botToken: string | undefined, data: string): TelegramContact {
  if (!botToken) throw new ServiceUnavailableException({ message: 'Telegram sign-in is not set up yet.', code: 'TELEGRAM_NOT_CONFIGURED' });
  try {
    return verifyTelegramContact(data, botToken);
  } catch (e) {
    if (!(e instanceof TelegramInitDataError)) throw e;
    throw new HttpException({ message: 'We could not confirm the phone number from Telegram. Type it in instead.', code: 'TELEGRAM_CONTACT_INVALID', fieldErrors: { phone: ['We could not confirm this number from Telegram. Type it in instead.'] } }, 400);
  }
}
