import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { promises as fs } from 'fs';
import { randomUUID } from 'crypto';
import * as path from 'path';
import { PrismaService } from '../database/prisma.service';
import { AppConfig, CONFIG } from '../config/configuration';
import { UsersService } from '../users/users.service';
import { SessionsService } from '../sessions/sessions.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RequestContext } from '../common/utils/request-context';
import { toPublicUser } from '../users/user.mapper';
import { hashPassword } from '../auth/auth.service';
import { sniffImage } from './avatar';
import { ChangeEmailDto, ChangePasswordDto, ChangePhoneDto, UpdateProfileDto } from './dto/profile.dto';
import { notice } from '../notifications/messages';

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

  async update(userId: string, dto: UpdateProfileDto, ctx: RequestContext, telegramProvided: boolean) {
    const user = await this.requireUser(userId);
    const data: { fullName?: string; telegramUsername?: string | null; preferredLanguage?: string } = {};
    if (dto.fullName !== undefined) data.fullName = dto.fullName;
    if (dto.preferredLanguage !== undefined && dto.preferredLanguage !== user.preferredLanguage) data.preferredLanguage = dto.preferredLanguage;
    if (telegramProvided) {
      const next = dto.telegramUsername ?? null;
      if (next && next !== user.telegramUsername) {
        const taken = await this.prisma.user.findUnique({ where: { telegramUsername: next }, select: { id: true } });
        if (taken && taken.id !== userId) {
          throw new ConflictException({ message: 'That Telegram username is already linked to another account.', code: 'DUPLICATE_ACCOUNT', fieldErrors: { telegramUsername: ['That Telegram username is already linked to another account.'] } });
        }
      }
      data.telegramUsername = next;
    }
    if (Object.keys(data).length === 0) return { user: toPublicUser(user) };

    await this.prisma.user.update({ where: { id: userId }, data });
    if (data.fullName !== undefined && data.fullName !== user.fullName) await this.activity.log(userId, 'PROFILE_UPDATED', ctx);
    if (data.telegramUsername !== undefined && data.telegramUsername !== user.telegramUsername) await this.activity.log(userId, 'TELEGRAM_CHANGED', ctx);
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
    await this.notifications.create(userId, 'SECURITY', notice('account.emailChanged', { email: dto.newEmail }));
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
    await this.notifications.create(userId, 'SECURITY', notice('account.phoneChanged', { phone: dto.newPhone }));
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
    await this.notifications.create(userId, 'SECURITY', revoked > 0 ? notice('account.passwordChangedOthers', { count: revoked }) : notice('account.passwordChanged'));
    return { ok: true, otherSessionsSignedOut: revoked };
  }

  // ---------- Avatar ----------

  private avatarDir() {
    return path.resolve(this.config.uploadDir, 'avatars');
  }

  async setAvatar(userId: string, file: { buffer: Buffer } | undefined, ctx: RequestContext) {
    if (!file?.buffer?.length) {
      throw new BadRequestException({ message: 'Choose an image to upload.', code: 'VALIDATION_FAILED', fieldErrors: { avatar: ['Choose an image to upload.'] } });
    }
    const kind = sniffImage(file.buffer);
    if (!kind) {
      throw new BadRequestException({ message: 'Use a JPEG, PNG or WebP image.', code: 'INVALID_IMAGE', fieldErrors: { avatar: ['Use a JPEG, PNG or WebP image.'] } });
    }
    await fs.mkdir(this.avatarDir(), { recursive: true });
    const filename = `${randomUUID()}.${kind.ext}`; // server-generated: no path traversal possible
    await fs.writeFile(path.join(this.avatarDir(), filename), file.buffer, { mode: 0o640 });

    const existing = await this.prisma.userProfile.findUnique({ where: { userId } });
    await this.prisma.userProfile.upsert({
      where: { userId },
      update: { avatarFile: filename, avatarMime: kind.mime },
      create: { userId, avatarFile: filename, avatarMime: kind.mime },
    });
    if (existing?.avatarFile) await fs.rm(path.join(this.avatarDir(), path.basename(existing.avatarFile)), { force: true });
    await this.activity.log(userId, 'AVATAR_UPDATED', ctx);
    return this.get(userId);
  }

  async removeAvatar(userId: string, ctx: RequestContext) {
    const profile = await this.prisma.userProfile.findUnique({ where: { userId } });
    if (profile?.avatarFile) {
      await this.prisma.userProfile.update({ where: { userId }, data: { avatarFile: null, avatarMime: null } });
      await fs.rm(path.join(this.avatarDir(), path.basename(profile.avatarFile)), { force: true });
      await this.activity.log(userId, 'AVATAR_REMOVED', ctx);
    }
    return this.get(userId);
  }

  async getAvatar(userId: string) {
    const profile = await this.prisma.userProfile.findUnique({ where: { userId } });
    if (!profile?.avatarFile || !profile.avatarMime) throw new NotFoundException('No profile picture.');
    return { file: path.join(this.avatarDir(), path.basename(profile.avatarFile)), mime: profile.avatarMime };
  }
}
