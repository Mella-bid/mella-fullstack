import { Inject, Injectable } from '@nestjs/common';
import { OneTimeCode, Prisma } from '@prisma/client';
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'crypto';
import { AppConfig, CONFIG } from '../config/configuration';
import { PrismaService } from '../database/prisma.service';

export const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 60_000;
const MAX_PER_DAY = 5;
const DAY_MS = 86_400_000;

export type CodePurpose = 'PASSWORD_RESET' | 'VERIFY_EMAIL';
/** Where a code was sent. It stops working if the account's address or Telegram link changes afterwards. */
export interface CodeTargets { telegramId?: string | null; email?: string | null }

/**
 * 6-digit codes. Limits are per account and purpose (not per IP): 5 guesses per code, one code a minute,
 * 5 a day, and only the newest works. Only a keyed hash is stored.
 */
@Injectable()
export class OneTimeCodesService {
  constructor(private readonly prisma: PrismaService, @Inject(CONFIG) config: AppConfig) {
    this.key = createHmac('sha256', config.jwtAccessSecret).update('mella:one-time-codes:v2').digest();
  }

  /**
   * Keyed, so a leaked table cannot be reversed by trying all million codes. The key is derived from the
   * server secret for this one purpose, so it is never the same key that signs sign-in tokens.
   */
  private readonly key: Buffer;

  private hash(id: string, code: string) {
    return createHmac('sha256', this.key).update(`${id}:${code}`).digest('hex');
  }

  /** Null when the account has asked too often. */
  async issue(userId: string, purpose: CodePurpose, targets: CodeTargets): Promise<{ id: string; code: string } | null> {
    const id = randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    return this.prisma.$transaction(async (tx) => {
      // One request at a time per account, so parallel requests cannot slip past the limits.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
      const now = Date.now();
      await tx.oneTimeCode.deleteMany({ where: { userId, createdAt: { lt: new Date(now - DAY_MS) } } });
      const recent = await tx.oneTimeCode.findMany({ where: { userId, purpose }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
      if (recent.length >= MAX_PER_DAY || (recent[0] && now - recent[0].createdAt.getTime() < COOLDOWN_MS)) return null;
      await tx.oneTimeCode.create({
        data: {
          id, userId, purpose, telegramId: targets.telegramId ?? null, email: targets.email ?? null, codeHash: this.hash(id, code),
          createdAt: new Date(now), expiresAt: new Date(now + CODE_MINUTES * 60_000),
        },
      });
      return { id, code };
    });
  }

  /** For a code that could not be delivered: it must not count against the limits. */
  async discard(id: string) {
    await this.prisma.oneTimeCode.deleteMany({ where: { id } });
  }

  /** Counts the guess before checking it, so parallel guesses cannot exceed the limit. */
  async check(user: { id: string; email: string; telegramId: string | null }, purpose: CodePurpose, code: string): Promise<OneTimeCode | null> {
    const row = await this.prisma.oneTimeCode.findFirst({ where: { userId: user.id, purpose }, orderBy: { createdAt: 'desc' } });
    if (!row || (row.telegramId && row.telegramId !== user.telegramId) || (row.email && row.email !== user.email)) return null;
    const counted = await this.prisma.oneTimeCode.updateMany({
      where: { id: row.id, usedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } },
    });
    const matches = timingSafeEqual(Buffer.from(row.codeHash, 'hex'), Buffer.from(this.hash(row.id, code), 'hex'));
    return counted.count === 1 && matches ? row : null;
  }

  /** Uses the code up. False when another request already did. */
  async claim(tx: Prisma.TransactionClient, id: string) {
    const now = new Date();
    return (await tx.oneTimeCode.updateMany({ where: { id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })).count === 1;
  }
}
