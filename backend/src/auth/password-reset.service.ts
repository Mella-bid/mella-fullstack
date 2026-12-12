import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ActivityService } from '../activity/activity.service';
import { RequestContext } from '../common/utils/request-context';
import { toLanguage } from '../common/validators';
import { PrismaService } from '../database/prisma.service';
import { notice } from '../notifications/messages';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { hashPassword } from './auth.service';
import { ResetPasswordDto } from './dto/auth.dto';
import { EmailService } from './email.service';
import { clearAllLoginLocks } from './login-throttle';
import { CODE_MINUTES, OneTimeCodesService } from './one-time-codes.service';
import { TelegramBotService } from './telegram-bot.service';

/**
 * "Forgot password" for customers. The code goes to their linked Telegram and to their email.
 * When Telegram is linked, an email address nobody has verified is left out: it may be mistyped.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger('PasswordReset');

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly codes: OneTimeCodesService,
    private readonly bot: TelegramBotService,
    private readonly email: EmailService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Works in the background on purpose: the caller's answer and its timing are the same for everyone. */
  request(identifier: string): void {
    void this.sendCode(identifier).catch((e: Error) => this.logger.error(`Reset request failed: ${e.name}`));
  }

  private async eligible(identifier: string) {
    const user = await this.users.findByIdentifier(identifier);
    if (!user || user.status !== 'ACTIVE' || user.roles.some((r) => r.role.level !== 'CUSTOMER')) return null;
    return user;
  }

  private async sendCode(identifier: string) {
    const user = await this.eligible(identifier);
    if (!user) return;
    const telegramId = user.telegramId;
    const email = this.email.configured && (user.emailVerifiedAt || !telegramId) ? user.email : null;
    if (!telegramId && !email) return;
    const issued = await this.codes.issue(user.id, 'PASSWORD_RESET', { telegramId, email });
    if (!issued) return;
    const { id, code } = issued;
    const lang = toLanguage(user.preferredLanguage);
    const text = {
      en: {
        intro: 'Your Mella password reset code is', copy: 'Copy code', subject: 'Reset your Mella password',
        footer: `It works for ${CODE_MINUTES} minutes. Mella staff will never ask for it. If you did not request this, ignore this message: your password has not changed.`,
      },
      am: {
        intro: 'የመላ የይለፍ ቃል መቀየሪያ ኮድዎ፦', copy: 'ኮዱን ቅዳ', subject: 'የመላ የይለፍ ቃልዎን ይቀይሩ',
        footer: `ኮዱ ለ${CODE_MINUTES} ደቂቃዎች ይሠራል። የመላ ሠራተኞች ይህን ኮድ በፍጹም አይጠይቁዎትም። እርስዎ ካልጠየቁት መልእክቱን ችላ ይበሉት፤ የይለፍ ቃልዎ አልተቀየረም።`,
      },
    }[lang];
    const sent = await Promise.all([
      telegramId ? this.bot.send(telegramId, `${text.intro} <code>${code}</code>\n\n${text.footer}`, { label: text.copy, copy: code }) : false,
      email ? this.email.sendCode(email, text.subject, code, text.footer, lang) : false,
    ]);
    // Not delivered anywhere (for example the bot may not write to them yet): do not make them wait to try again.
    if (!sent.some(Boolean)) await this.codes.discard(id);
  }

  async reset(dto: ResetPasswordDto, ctx: RequestContext) {
    const invalid = () => new BadRequestException({
      message: 'That code is not correct or has expired. Check it, or ask for a new one.', code: 'RESET_CODE_INVALID',
      fieldErrors: { code: ['That code is not correct or has expired.'] },
    });
    const user = await this.eligible(dto.identifier);
    const row = user && (await this.codes.check(user, 'PASSWORD_RESET', dto.code));
    if (!user || !row) throw invalid();

    const passwordHash = await hashPassword(dto.newPassword);
    const now = new Date();
    const done = await this.prisma.$transaction(async (tx) => {
      if (!(await this.codes.claim(tx, row.id))) return false;
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash, passwordChangedAt: now, mustChangePassword: false, failedLoginAttempts: 0, lockedUntil: null,
          // The code went to this address only, so using it proves they can read it.
          ...(row.email && !row.telegramId && !user.emailVerifiedAt ? { emailVerifiedAt: now } : {}),
        },
      });
      await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now, revokedReason: 'password_reset' } });
      await clearAllLoginLocks(tx, user.id);
      return true;
    });
    if (!done) throw invalid();
    await this.activity.log(user.id, 'PASSWORD_CHANGED', ctx, { via: 'reset_code' });
    await this.notifications.create(user.id, 'SECURITY', notice('account.passwordReset'));
    return { ok: true };
  }
}
