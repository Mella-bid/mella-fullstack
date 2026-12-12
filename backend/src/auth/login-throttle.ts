import { Prisma } from '@prisma/client';
import { sha256 } from '../common/utils/crypto';
import { classifyIdentifier } from '../common/utils/normalize';

/**
 * Sign-in lockout, in two layers:
 *  - per account AND address (LoginThrottle): after LOGIN_MAX_ATTEMPTS wrong passwords from one address, that
 *    address is locked out of that account. Someone else typing your email wrongly locks only themselves.
 *  - per account (User.failedLoginAttempts): after LOGIN_ACCOUNT_MAX_ATTEMPTS wrong passwords from anywhere,
 *    the whole account is locked, so spreading guesses over many addresses does not help either.
 * Counters are incremented in the database, so parallel guesses cannot slip past the limit.
 */

type Db = Prisma.TransactionClient;

/** How long a counter for an address is kept after its last failure. */
const STALE_MS = 86_400_000;

export const loginSubject = (userId: string) => `user:${userId}`;

/** For an identifier with no account: hashed, so typed emails and phone numbers are never stored. */
export const unknownSubject = (identifier: string) => {
  const { kind, value } = classifyIdentifier(identifier);
  return `ident:${sha256(`${kind}:${value}`)}`;
};

const addressOf = (ip: string | null) => ip || 'unknown';

/** The time this address is locked out of this subject until, if it is. */
export async function addressLockedUntil(db: Db, subject: string, ip: string | null): Promise<Date | null> {
  const row = await db.loginThrottle.findUnique({ where: { subject_ipAddress: { subject, ipAddress: addressOf(ip) } }, select: { lockedUntil: true } });
  return row?.lockedUntil && row.lockedUntil > new Date() ? row.lockedUntil : null;
}

/** Counts a failure from this address. True when this failure locked it (exactly one caller sees true). */
export async function recordAddressFailure(db: Db, subject: string, ip: string | null, max: number, lockMinutes: number): Promise<boolean> {
  const ipAddress = addressOf(ip);
  const key = { subject_ipAddress: { subject, ipAddress } };
  await db.loginThrottle.deleteMany({ where: { updatedAt: { lt: new Date(Date.now() - STALE_MS) } } });
  const row = await db.loginThrottle.upsert({
    where: key, create: { subject, ipAddress, failedAttempts: 1 }, update: { failedAttempts: { increment: 1 } },
  });
  if (row.failedAttempts < max) return false;
  const locked = await db.loginThrottle.updateMany({
    where: { subject, ipAddress, failedAttempts: { gte: max } },
    data: { failedAttempts: 0, lockedUntil: new Date(Date.now() + lockMinutes * 60_000) },
  });
  return locked.count === 1;
}

/** Counts a failure against the whole account. True when this failure locked it. */
export async function recordAccountFailure(db: Db, userId: string, max: number, lockMinutes: number): Promise<boolean> {
  const { failedLoginAttempts } = await db.user.update({
    where: { id: userId }, data: { failedLoginAttempts: { increment: 1 } }, select: { failedLoginAttempts: true },
  });
  if (failedLoginAttempts < max) return false;
  const locked = await db.user.updateMany({
    where: { id: userId, failedLoginAttempts: { gte: max } },
    data: { failedLoginAttempts: 0, lockedUntil: new Date(Date.now() + lockMinutes * 60_000) },
  });
  return locked.count === 1;
}

/** After a successful sign-in from this address. */
export function clearAddressFailures(db: Db, subject: string, ip: string | null) {
  return db.loginThrottle.deleteMany({ where: { subject, ipAddress: addressOf(ip) } });
}

/** After a password reset or change: every lock on the account is lifted. */
export function clearAllLoginLocks(db: Db, userId: string) {
  return db.loginThrottle.deleteMany({ where: { subject: loginSubject(userId) } });
}
