import {
  ConflictException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, NotFoundException, UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import { AppConfig, CONFIG } from '../config/configuration';
import { UsersService } from '../users/users.service';
import { SessionsService } from '../sessions/sessions.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RequestContext } from '../common/utils/request-context';
import { toPublicUser } from '../users/user.mapper';
import { ROLES } from '../database/rbac';
import { LoginDto, RegisterDto } from './dto/auth.dto';
import { notice } from '../notifications/messages';
import { TELEGRAM_SIGN_IN_MAX_AGE_SECONDS, telegramContactOrThrow, telegramIdentityOrThrow } from './telegram-init-data';
import {
  addressLockedUntil, clearAddressFailures, loginSubject, recordAccountFailure, recordAddressFailure, unknownSubject,
} from './login-throttle';

// OWASP-recommended argon2id parameters (19 MiB, 2 iterations, 1 lane).
export const ARGON_OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
export const hashPassword = (pw: string) => argon2.hash(pw, ARGON_OPTIONS);

@Injectable()
export class AuthService {
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    private readonly jwt: JwtService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  private issueAccessToken(userId: string, sessionId: string) {
    return this.jwt.signAsync({ sub: userId, sid: sessionId }, { expiresIn: this.config.accessTokenTtlSeconds });
  }

  async register(dto: RegisterDto, ctx: RequestContext) {
    // Signing up inside the Telegram Mini App: link the account at once, and trust a phone number only
    // when Telegram signed it for this same Telegram user.
    const tg = dto.telegramInitData ? telegramIdentityOrThrow(this.config.telegramBotToken, dto.telegramInitData, 400) : null;
    if (tg && (await this.prisma.user.findUnique({ where: { telegramId: tg.id }, select: { id: true } }))) {
      throw new ConflictException({ message: 'This Telegram account already has a Mella account. Use “Continue with Telegram” to sign in.', code: 'TELEGRAM_ALREADY_LINKED' });
    }
    const contact = tg && dto.telegramContact ? telegramContactOrThrow(this.config.telegramBotToken, dto.telegramContact) : null;
    const phoneVerified = !!contact && contact.userId === tg!.id && contact.phone === dto.phone;

    const clash = await this.prisma.user.findMany({
      where: { OR: [{ email: dto.email }, { phone: dto.phone }] },
      select: { email: true, phone: true },
    });
    if (clash.length) {
      const fieldErrors: Record<string, string[]> = {};
      if (clash.some((u) => u.email === dto.email)) fieldErrors.email = ['An account with this email already exists.'];
      if (clash.some((u) => u.phone === dto.phone)) fieldErrors.phone = ['An account with this phone number already exists.'];
      throw new ConflictException({ message: 'Some details are already registered.', code: 'DUPLICATE_ACCOUNT', fieldErrors });
    }

    const customer = await this.prisma.role.findUniqueOrThrow({ where: { name: ROLES.CUSTOMER } });
    // A Telegram username belongs to one Telegram account at a time; an older copy elsewhere is stale.
    if (tg?.username) await this.prisma.user.updateMany({ where: { telegramUsername: tg.username }, data: { telegramUsername: null } });
    let user;
    try {
      user = await this.prisma.user.create({
        data: {
          fullName: dto.fullName,
          email: dto.email,
          phone: dto.phone,
          preferredLanguage: dto.preferredLanguage ?? null,
          passwordHash: await hashPassword(dto.password),
          termsAcceptedAt: new Date(),
          ...(tg ? { telegramId: tg.id, telegramUsername: tg.username, telegramLinkedAt: new Date() } : {}),
          ...(phoneVerified ? { phoneVerifiedAt: new Date() } : {}),
          lastLoginAt: new Date(),
          profile: { create: {} },
          roles: { create: { roleId: customer.id } },
        },
        include: { profile: true, roles: { include: { role: true } } },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException({ message: 'Some details are already registered.', code: 'DUPLICATE_ACCOUNT' });
      }
      throw e;
    }

    await this.activity.log(user.id, 'REGISTERED', ctx, tg ? { via: 'telegram', phoneVerified } : undefined);
    if (tg) await this.activity.log(user.id, 'TELEGRAM_CHANGED', ctx, { action: 'linked', telegramUsername: tg.username });
    await this.notifications.create(user.id, 'WELCOME', notice('account.welcome'));
    const { session, refreshToken } = await this.sessions.create(user.id, ctx, false);
    return { user: toPublicUser(user), session, refreshToken, accessToken: await this.issueAccessToken(user.id, session.id) };
  }

  async login(dto: LoginDto, ctx: RequestContext) {
    const rejected = () => new UnauthorizedException({ message: 'The details you entered are not correct.', code: 'INVALID_CREDENTIALS' });
    const lockedOut = (until: Date) => {
      const minutes = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000));
      return new HttpException(
        { message: `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, code: 'ACCOUNT_LOCKED' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    };
    const { loginMaxAttempts: max, loginAccountMaxAttempts: accountMax, loginLockMinutes: lockMinutes } = this.config;
    const user = await this.users.findByIdentifier(dto.identifier);
    // Unknown identifiers are counted and locked the same way, so a lock does not reveal that an account exists.
    const subject = user ? loginSubject(user.id) : unknownSubject(dto.identifier);

    const addressLock = await addressLockedUntil(this.prisma, subject, ctx.ip);
    if (addressLock) throw lockedOut(addressLock);
    if (user?.lockedUntil && user.lockedUntil > new Date()) throw lockedOut(user.lockedUntil);

    if (!user) {
      // Equalise timing so response time does not reveal which accounts exist.
      this.dummyHash ??= hashPassword('mella-timing-equaliser');
      await argon2.verify(await this.dummyHash, dto.password).catch(() => false);
      await recordAddressFailure(this.prisma, subject, ctx.ip, max, lockMinutes);
      await this.activity.log(null, 'LOGIN_FAILED', ctx, { reason: 'unknown_identifier' });
      throw rejected();
    }

    const ok = await argon2.verify(user.passwordHash, dto.password).catch(() => false);
    if (!ok) {
      const addressLocked = await recordAddressFailure(this.prisma, subject, ctx.ip, max, lockMinutes);
      const accountLocked = await recordAccountFailure(this.prisma, user.id, accountMax, lockMinutes);
      await this.activity.log(user.id, 'LOGIN_FAILED', ctx);
      if (addressLocked || accountLocked) {
        await this.activity.log(user.id, 'ACCOUNT_LOCKED', ctx, { scope: accountLocked ? 'account' : 'address' });
        await this.notifications.create(user.id, 'SECURITY', accountLocked
          ? notice('account.locked', { attempts: accountMax, minutes: lockMinutes })
          : notice('account.lockedDevice', { attempts: max, minutes: lockMinutes }));
      }
      throw rejected();
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException({ message: 'This account is not active. Contact support for help.', code: 'ACCOUNT_INACTIVE' });
    }

    await clearAddressFailures(this.prisma, subject, ctx.ip);
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } });
    const { session, refreshToken } = await this.sessions.create(user.id, ctx, !!dto.rememberMe);
    await this.activity.log(user.id, 'LOGIN_SUCCEEDED', ctx, { sessionId: session.id });
    return { user: toPublicUser(user), session, refreshToken, accessToken: await this.issueAccessToken(user.id, session.id) };
  }

  /**
   * One-tap sign-in from the Telegram Mini App, for customers whose account is already linked to this
   * Telegram account. Staff always sign in with their password.
   */
  async telegramSignIn(initData: string, rememberMe: boolean, ctx: RequestContext) {
    const tg = telegramIdentityOrThrow(this.config.telegramBotToken, initData, 401, TELEGRAM_SIGN_IN_MAX_AGE_SECONDS);
    const user = await this.users.findByTelegramId(tg.id);
    if (!user) {
      await this.activity.log(null, 'LOGIN_FAILED', ctx, { reason: 'telegram_not_linked' });
      throw new NotFoundException({ message: 'No Mella account is linked to this Telegram account yet. Sign in with your email or phone once, then link Telegram.', code: 'TELEGRAM_NOT_LINKED' });
    }
    if (user.roles.some((r) => r.role.level !== 'CUSTOMER')) {
      throw new ForbiddenException({ message: 'Staff accounts sign in with their password.', code: 'TELEGRAM_SIGNIN_CUSTOMERS_ONLY' });
    }
    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException({ message: 'This account is not active. Contact support for help.', code: 'ACCOUNT_INACTIVE' });
    }
    // Keep the displayed username current (people change them); a stale copy elsewhere is cleared.
    await this.prisma.$transaction([
      ...(tg.username && tg.username !== user.telegramUsername
        ? [this.prisma.user.updateMany({ where: { telegramUsername: tg.username, id: { not: user.id } }, data: { telegramUsername: null } })]
        : []),
      this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), telegramUsername: tg.username } }),
    ]);
    const { session, refreshToken } = await this.sessions.create(user.id, ctx, rememberMe);
    await this.activity.log(user.id, 'LOGIN_SUCCEEDED', ctx, { sessionId: session.id, method: 'telegram' });
    const fresh = (await this.users.findById(user.id))!;
    return { user: toPublicUser(fresh), session, refreshToken, accessToken: await this.issueAccessToken(user.id, session.id) };
  }

  async refresh(rawToken: string | undefined, ctx: RequestContext) {
    if (!rawToken) throw new UnauthorizedException({ message: 'Please sign in.', code: 'NO_SESSION' });
    const { session, refreshToken } = await this.sessions.rotate(rawToken, ctx);
    const user = await this.users.findById(session.userId);
    if (!user || user.status !== 'ACTIVE') {
      await this.sessions.revoke(session.id, 'account_inactive');
      throw new UnauthorizedException({ message: 'Your session has expired. Please sign in again.', code: 'SESSION_EXPIRED' });
    }
    return { user: toPublicUser(user), session, refreshToken, accessToken: await this.issueAccessToken(user.id, session.id) };
  }

  async logout(sessionId: string | undefined, userId: string | undefined, ctx: RequestContext) {
    if (!sessionId) return;
    await this.sessions.revoke(sessionId, 'logout');
    if (userId) await this.activity.log(userId, 'LOGOUT', ctx);
  }
}
