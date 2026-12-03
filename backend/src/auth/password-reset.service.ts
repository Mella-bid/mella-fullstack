import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'crypto';
import { ActivityService } from '../activity/activity.service';
import { RequestContext } from '../common/utils/request-context';
import { AppConfig, CONFIG } from '../config/configuration';
import { PrismaService } from '../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { hashPassword } from './auth.service';
import { ResetPasswordDto } from './dto/auth.dto';
import { TelegramBotService } from './telegram-bot.service';

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 60_000;
const MAX_PER_DAY = 5;
const DAY_MS = 86_400_000;

/**
 * "Forgot password" for customers, with a 6-digit code sent to their linked Telegram account.
 * Limits are per account (not per IP): 5 guesses per code, 5 codes a day, and only the newest code works.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger('PasswordReset');

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly bot: TelegramBotService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  /** Keyed, so a leaked table cannot be reversed by trying all million codes. */
  private hash(id: string, code: string) {
    return createHmac('sha256', this.config.jwtAccessSecret).update(`password-reset:${id}:${code}`).digest('hex');
  }

  /** Works in the background on purpose: the caller's answer and its timing are the same for everyone. */
  request(identifier: string): void {
    void this.sendCode(identifier).catch((e: Error) => this.logger.error(`Reset request failed: ${e.name}`));
  }

  private async eligible(identifier: string) {
    const user = await this.users.findByIdentifier(identifier);
    if (!user?.telegramId || user.status !== 'ACTIVE' || user.roles.some((r) => r.role.level !== 'CUSTOMER')) return null;
    return { id: user.id, telegramId: user.telegramId };
  }

  private async sendCode(identifier: string) {
    const user = await this.eligible(identifier);
    if (!user) return;
    const id = randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const created = await this.prisma.$transaction(async (tx) => {
      // One request at a time per account, so parallel requests cannot slip past the limits.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
      const now = Date.now();
      await tx.passwordReset.deleteMany({ where: { userId: user.id, createdAt: { lt: new Date(now - DAY_MS) } } });
      const recent = await tx.passwordReset.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
      if (recent.length >= MAX_PER_DAY || (recent[0] && now - recent[0].createdAt.getTime() < COOLDOWN_MS)) return false;
      await tx.passwordReset.create({
        data: { id, userId: user.id, telegramId: user.telegramId, codeHash: this.hash(id, code), createdAt: new Date(now), expiresAt: new Date(now + CODE_MINUTES * 60_000) },
      });
      return true;
    });
    if (!created) return;
    const sent = await this.bot.send(
      user.telegramId,
      `Your Mella password reset code is <code>${code}</code>\n\nIt works for ${CODE_MINUTES} minutes. Mella staff will never ask for it. If you did not request this, ignore this message: your password has not changed.`,
      { label: 'Copy code', text: code },
    );
    // Not delivered (for example the bot may not write to them yet): do not make them wait to try again.
    if (!sent) await this.prisma.passwordReset.deleteMany({ where: { id } });
  }

  async reset(dto: ResetPasswordDto, ctx: RequestContext) {
    const invalid = () => new BadRequestException({
      message: 'That code is not correct or has expired. Check it, or ask for a new one.', code: 'RESET_CODE_INVALID',
      fieldErrors: { code: ['That code is not correct or has expired.'] },
    });
    const user = await this.eligible(dto.identifier);
    if (!user) throw invalid();
    const row = await this.prisma.passwordReset.findFirst({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
    if (!row || row.telegramId !== user.telegramId) throw invalid();

    // Count the guess before checking it, so parallel guesses cannot exceed the limit.
    const usable = { id: row.id, usedAt: null, expiresAt: { gt: new Date() } };
    const counted = await this.prisma.passwordReset.updateMany({ where: { ...usable, attempts: { lt: MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } });
    const matches = timingSafeEqual(Buffer.from(row.codeHash, 'hex'), Buffer.from(this.hash(row.id, dto.code), 'hex'));
    if (counted.count === 0 || !matches) throw invalid();

    const passwordHash = await hashPassword(dto.newPassword);
    const now = new Date();
    const done = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordReset.updateMany({ where: usable, data: { usedAt: now } });
      if (claimed.count === 0) return false;
      await tx.user.update({ where: { id: user.id }, data: { passwordHash, passwordChangedAt: now, mustChangePassword: false, failedLoginAttempts: 0, lockedUntil: null } });
      await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now, revokedReason: 'password_reset' } });
      return true;
    });
    if (!done) throw invalid();
    await this.activity.log(user.id, 'PASSWORD_CHANGED', ctx, { via: 'telegram_reset' });
    await this.notifications.create(user.id, 'SECURITY', 'Password reset', 'Your password was reset with a code sent to your Telegram, and all devices were signed out.');
    return { ok: true };
  }
}
