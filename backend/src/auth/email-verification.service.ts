import { BadRequestException, HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { toLanguage } from '../common/validators';
import { PrismaService } from '../database/prisma.service';
import { CODE_MINUTES, OneTimeCodesService } from './one-time-codes.service';
import { EmailService } from './email.service';

/** Proves that a signed-in person can read their account's email address. */
@Injectable()
export class EmailVerificationService {
  constructor(private readonly prisma: PrismaService, private readonly codes: OneTimeCodesService, private readonly email: EmailService) {}

  async send(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, emailVerifiedAt: true, preferredLanguage: true } });
    if (user.emailVerifiedAt) return { ok: true };
    if (!this.email.configured) throw new ServiceUnavailableException({ message: 'Email verification is not set up yet.', code: 'EMAIL_NOT_CONFIGURED' });
    const issued = await this.codes.issue(userId, 'VERIFY_EMAIL', { email: user.email });
    if (!issued) throw new HttpException({ message: 'You can ask for one code a minute, and 5 a day. Check your inbox and spam folder for the last one.', code: 'TOO_MANY_CODES' }, 429);
    const lang = toLanguage(user.preferredLanguage);
    const [subject, footer] = lang === 'am'
      ? ['ኢሜይልዎን ለመላ ያረጋግጡ', `ኮዱ ለ${CODE_MINUTES} ደቂቃዎች ይሠራል። በመላ ካልተመዘገቡ ይህን ኢሜይል ችላ ይበሉት።`]
      : ['Verify your email for Mella', `It works for ${CODE_MINUTES} minutes. If you did not sign up for Mella, ignore this email.`];
    const sent = await this.email.sendCode(user.email, subject, issued.code, footer, lang);
    if (!sent) {
      await this.codes.discard(issued.id);
      throw new ServiceUnavailableException({ message: 'We could not send the email. Please try again in a few minutes.', code: 'EMAIL_NOT_SENT' });
    }
    return { ok: true };
  }

  async verify(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, email: true, telegramId: true, emailVerifiedAt: true } });
    if (user.emailVerifiedAt) return;
    const row = await this.codes.check(user, 'VERIFY_EMAIL', code);
    // The address is part of the condition, so a change made at the same moment is never marked verified.
    const done = row && (await this.prisma.$transaction(async (tx) =>
      (await this.codes.claim(tx, row.id)) && (await tx.user.updateMany({ where: { id: userId, email: row.email! }, data: { emailVerifiedAt: new Date() } })).count === 1));
    if (!done) throw new BadRequestException({ message: 'That code is not correct or has expired.', code: 'EMAIL_CODE_INVALID', fieldErrors: { code: ['That code is not correct or has expired.'] } });
  }
}
