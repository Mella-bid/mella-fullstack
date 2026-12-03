import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import { AppConfig, CONFIG } from '../config/configuration';
import { UsersService } from '../users/users.service';
import { SessionsService } from '../sessions/sessions.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RequestContext } from '../common/utils/request-context';
import { toPublicUser } from '../users/user.mapper';
import { telegramIdentityOrThrow } from '../auth/telegram-init-data';
import { hashPassword } from '../auth/auth.service';
import { sniffImage } from './avatar';
import { ChangeEmailDto, ChangePasswordDto, ChangePhoneDto, UpdateProfileDto } from './dto/profile.dto';

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  private async requireUser(id: string) {
    const user = await this.users.findById(id);
    if (!user) throw new NotFoundException('Account not found.');
    return user;
  }

  /** Sensitive changes need the current password (re-authentication). */
  private async confirmPassword(passwordHash: string, candidate: string) {
    const ok = await argon2.verify(passwordHash, candidate).catch(() => false);
    if (!ok) {
      throw new UnauthorizedException({ message: 'Your current password is not correct.', code: 'INVALID_CURRENT_PASSWORD', fieldErrors: { currentPassword: ['Your current password is not correct.'] } });
    }
  }

  async get(userId: string) {
    return { user: toPublicUser(await this.requireUser(userId)) };
  }

  async update(userId: string, dto: UpdateProfileDto, ctx: RequestContext) {
    if (dto.telegramAlerts !== undefined) await this.prisma.user.update({ where: { id: userId }, data: { telegramAlerts: dto.telegramAlerts } });
    const user = await this.requireUser(userId);
    if (dto.fullName === undefined || dto.fullName === user.fullName) return { user: toPublicUser(user) };
    await this.prisma.user.update({ where: { id: userId }, data: { fullName: dto.fullName } });
    await this.activity.log(userId, 'PROFILE_UPDATED', ctx);
    return this.get(userId);
  }

  // ---------- Telegram ----------
  // Linked only with data Telegram signed inside the Mini App, keyed by the permanent Telegram id.

  async linkTelegram(userId: string, initData: string, ctx: RequestContext) {
    const tg = telegramIdentityOrThrow(this.config.telegramBotToken, initData, 400);
    const owner = await this.prisma.user.findUnique({ where: { telegramId: tg.id }, select: { id: true } });
    if (owner && owner.id !== userId) {
      throw new ConflictException({ message: 'This Telegram account is already linked to another Mella account. Unlink it there first.', code: 'TELEGRAM_ALREADY_LINKED' });
    }
    await this.prisma.$transaction([
      // A username belongs to one Telegram account at a time; an older copy on another Mella account is stale.
      ...(tg.username ? [this.prisma.user.updateMany({ where: { telegramUsername: tg.username, id: { not: userId } }, data: { telegramUsername: null } })] : []),
      this.prisma.user.update({ where: { id: userId }, data: { telegramId: tg.id, telegramUsername: tg.username, telegramLinkedAt: new Date() } }),
    ]);
    await this.activity.log(userId, 'TELEGRAM_CHANGED', ctx, { action: 'linked', telegramUsername: tg.username });
    await this.notifications.create(userId, 'SECURITY', 'Telegram linked', `Your Telegram account${tg.username ? ` @${tg.username}` : ''} is now linked to Mella. If this was not you, unlink it in Settings and change your password.`);
    return this.get(userId);
  }

  async unlinkTelegram(userId: string, ctx: RequestContext) {
    const user = await this.requireUser(userId);
    if (!user.telegramId) return this.get(userId);
    await this.prisma.user.update({ where: { id: userId }, data: { telegramId: null, telegramUsername: null, telegramLinkedAt: null } });
    await this.activity.log(userId, 'TELEGRAM_CHANGED', ctx, { action: 'unlinked' });
    return this.get(userId);
  }

  async changeEmail(userId: string, dto: ChangeEmailDto, ctx: RequestContext) {
    const user = await this.requireUser(userId);
    await this.confirmPassword(user.passwordHash, dto.currentPassword);
    if (dto.newEmail === user.email) {
      throw new BadRequestException({ message: 'That is already your email address.', code: 'VALIDATION_FAILED', fieldErrors: { newEmail: ['That is already your email address.'] } });
    }
    if (await this.prisma.user.findUnique({ where: { email: dto.newEmail }, select: { id: true } })) {
      throw new ConflictException({ message: 'An account with this email already exists.', code: 'DUPLICATE_ACCOUNT', fieldErrors: { newEmail: ['An account with this email already exists.'] } });
    }
    await this.prisma.user.update({ where: { id: userId }, data: { email: dto.newEmail, emailVerifiedAt: null } });
    await this.activity.log(userId, 'EMAIL_CHANGED', ctx);
    await this.notifications.create(userId, 'SECURITY', 'Email address changed', `Your sign-in email is now ${dto.newEmail}. If you did not do this, change your password right away.`);
    return this.get(userId);
  }

  async changePhone(userId: string, dto: ChangePhoneDto, ctx: RequestContext) {
    const user = await this.requireUser(userId);
    await this.confirmPassword(user.passwordHash, dto.currentPassword);
    if (dto.newPhone === user.phone) {
      throw new BadRequestException({ message: 'That is already your phone number.', code: 'VALIDATION_FAILED', fieldErrors: { newPhone: ['That is already your phone number.'] } });
    }
    if (await this.prisma.user.findUnique({ where: { phone: dto.newPhone }, select: { id: true } })) {
      throw new ConflictException({ message: 'An account with this phone number already exists.', code: 'DUPLICATE_ACCOUNT', fieldErrors: { newPhone: ['An account with this phone number already exists.'] } });
    }
    await this.prisma.user.update({ where: { id: userId }, data: { phone: dto.newPhone, phoneVerifiedAt: null } });
    await this.activity.log(userId, 'PHONE_CHANGED', ctx);
    await this.notifications.create(userId, 'SECURITY', 'Phone number changed', `Your phone number is now ${dto.newPhone}. If you did not do this, change your password right away.`);
    return this.get(userId);
  }

  async changePassword(userId: string, sessionId: string, dto: ChangePasswordDto, ctx: RequestContext) {
    const user = await this.requireUser(userId);
    await this.confirmPassword(user.passwordHash, dto.currentPassword);
    if (dto.newPassword === dto.currentPassword) {
      throw new BadRequestException({ message: 'Choose a password you have not used here before.', code: 'VALIDATION_FAILED', fieldErrors: { newPassword: ['Your new password must be different from the current one.'] } });
    }
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(dto.newPassword), passwordChangedAt: new Date(), mustChangePassword: false, failedLoginAttempts: 0, lockedUntil: null } });
    const { revoked } = await this.sessions.revokeOthers(userId, sessionId, ctx, 'password_changed');
    await this.activity.log(userId, 'PASSWORD_CHANGED', ctx, { otherSessionsSignedOut: revoked });
    await this.notifications.create(userId, 'SECURITY', 'Password changed', revoked > 0 ? `Your password was changed and ${revoked} other device${revoked === 1 ? ' was' : 's were'} signed out.` : 'Your password was changed.');
    return { ok: true, otherSessionsSignedOut: revoked };
  }

  // ---------- Avatar ----------
  // Stored in the database (UserAvatar): private, small, and free hosts have no persistent disk.

  async setAvatar(userId: string, file: { buffer: Buffer } | undefined, ctx: RequestContext) {
    if (!file?.buffer?.length) {
      throw new BadRequestException({ message: 'Choose an image to upload.', code: 'VALIDATION_FAILED', fieldErrors: { avatar: ['Choose an image to upload.'] } });
    }
    const kind = sniffImage(file.buffer);
    if (!kind) {
      throw new BadRequestException({ message: 'Use a JPEG, PNG or WebP image.', code: 'INVALID_IMAGE', fieldErrors: { avatar: ['Use a JPEG, PNG or WebP image.'] } });
    }
    const data = new Uint8Array(file.buffer);
    await this.prisma.$transaction(async (tx) => {
      await tx.userProfile.upsert({ where: { userId }, update: { avatarMime: kind.mime }, create: { userId, avatarMime: kind.mime } });
      await tx.userAvatar.upsert({ where: { userId }, update: { data, createdAt: new Date() }, create: { userId, data } });
    });
    await this.activity.log(userId, 'AVATAR_UPDATED', ctx);
    return this.get(userId);
  }

  async removeAvatar(userId: string, ctx: RequestContext) {
    const profile = await this.prisma.userProfile.findUnique({ where: { userId } });
    if (profile?.avatarMime) {
      await this.prisma.$transaction([
        this.prisma.userProfile.update({ where: { userId }, data: { avatarMime: null } }),
        this.prisma.userAvatar.deleteMany({ where: { userId } }),
      ]);
      await this.activity.log(userId, 'AVATAR_REMOVED', ctx);
    }
    return this.get(userId);
  }

  async getAvatar(userId: string) {
    const profile = await this.prisma.userProfile.findUnique({ where: { userId }, select: { avatarMime: true, avatar: { select: { data: true } } } });
    if (!profile?.avatarMime || !profile.avatar) throw new NotFoundException('No profile picture.');
    return { data: Buffer.from(profile.avatar.data), mime: profile.avatarMime };
  }
}
