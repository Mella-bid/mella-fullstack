import { ConflictException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AppConfig, CONFIG } from '../config/configuration';
import { generateOpaqueToken, sha256 } from '../common/utils/crypto';
import { describeDevice, RequestContext } from '../common/utils/request-context';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { notice } from '../notifications/messages';

/** A token reused this soon after rotation is treated as a multi-tab race, not theft. */
const REUSE_GRACE_MS = 10_000;
/** Answer to a refresh that lost a race with another tab. The cookies must be left alone: the winner's are valid. */
export const REFRESH_RACE = 'REFRESH_RACE';

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CONFIG) private readonly config: AppConfig,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
  ) {}

  private sessionLifetimeMs(rememberMe: boolean, isStaff: boolean) {
    // Staff sessions are short-lived whatever the "remember me" choice: admin access is never left open for days.
    if (isStaff) return this.config.adminSessionHours * 3_600_000;
    return rememberMe ? this.config.rememberSessionDays * 86_400_000 : this.config.defaultSessionHours * 3_600_000;
  }

  private async isStaff(userId: string) {
    return (await this.prisma.userRole.count({ where: { userId, role: { level: { not: 'CUSTOMER' } } } })) > 0;
  }

  /** Starts a new signed-in device and returns its first (raw) refresh token. */
  async create(userId: string, ctx: RequestContext, rememberMe: boolean) {
    const isStaff = await this.isStaff(userId);
    if (isStaff) rememberMe = false;
    const expiresAt = new Date(Date.now() + this.sessionLifetimeMs(rememberMe, isStaff));
    const raw = generateOpaqueToken();
    const session = await this.prisma.session.create({
      data: {
        userId,
        rememberMe,
        expiresAt,
        ipAddress: ctx.ip,
        userAgent: ctx.userAgent,
        deviceLabel: describeDevice(ctx.userAgent),
        refreshTokens: { create: { tokenHash: sha256(raw), expiresAt } },
      },
    });
    return { session, refreshToken: raw };
  }

  /**
   * Refresh-token rotation. Each token works exactly once. Replaying an already-used
   * token (outside a short grace window) revokes the whole session.
   */
  async rotate(rawToken: string, ctx: RequestContext) {
    const invalid = () => new UnauthorizedException({ message: 'Your session has expired. Please sign in again.', code: 'SESSION_EXPIRED' });
    const raced = () => new ConflictException({ message: 'Your session was just renewed in another tab. Try again.', code: REFRESH_RACE });
    const token = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(rawToken) }, include: { session: true } });
    if (!token) throw invalid();

    const { session } = token;
    const now = new Date();
    if (session.revokedAt || session.expiresAt <= now || token.revokedAt || token.expiresAt <= now) throw invalid();
    if (now.getTime() - session.lastUsedAt.getTime() > this.config.adminIdleMinutes * 60_000 && (await this.isStaff(session.userId))) {
      await this.revoke(session.id, 'idle_timeout');
      throw invalid();
    }

    if (token.usedAt) {
      // Another tab just renewed this session: its new cookies are on their way. Not an error worth signing out for.
      if (now.getTime() - token.usedAt.getTime() <= REUSE_GRACE_MS) throw raced();
      await this.revoke(session.id, 'token_reuse');
      await this.activity.log(session.userId, 'TOKEN_REUSE_DETECTED', ctx, { sessionId: session.id });
      await this.notifications.create(session.userId, 'SECURITY', notice('account.tokenReuse'));
      throw invalid();
    }

    const nextRaw = generateOpaqueToken();
    const claimed = await this.prisma.$transaction(async (tx) => {
      const res = await tx.refreshToken.updateMany({ where: { id: token.id, usedAt: null }, data: { usedAt: now } });
      if (res.count === 0) return false; // lost a race with a concurrent refresh
      const next = await tx.refreshToken.create({ data: { sessionId: session.id, tokenHash: sha256(nextRaw), expiresAt: session.expiresAt } });
      await tx.refreshToken.update({ where: { id: token.id }, data: { replacedById: next.id } });
      await tx.session.update({ where: { id: session.id }, data: { lastUsedAt: now, ipAddress: ctx.ip, userAgent: ctx.userAgent, deviceLabel: describeDevice(ctx.userAgent) } });
      return true;
    });
    if (!claimed) throw raced();
    return { session, refreshToken: nextRaw };
  }

  /** The live session a refresh token belongs to, if any (used by sign-out when the access cookie has lapsed). */
  async findByRefreshToken(rawToken: string) {
    const token = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(rawToken) }, select: { session: { select: { id: true, userId: true } } } });
    return token?.session ?? null;
  }

  /** Records a password re-confirmation, unlocking sensitive admin actions for the re-auth window. */
  markReauthenticated(sessionId: string) {
    return this.prisma.session.update({ where: { id: sessionId }, data: { reauthAt: new Date(), lastUsedAt: new Date() } });
  }

  revoke(sessionId: string, reason: string) {
    return this.prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: reason } });
  }

  async list(userId: string, currentSessionId: string) {
    const rows = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
      select: { id: true, deviceLabel: true, ipAddress: true, createdAt: true, lastUsedAt: true, expiresAt: true, rememberMe: true },
    });
    return rows.map((s) => ({ ...s, current: s.id === currentSessionId }));
  }

  async revokeOne(userId: string, sessionId: string, ctx: RequestContext) {
    const res = await this.prisma.session.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'user_revoked' } });
    if (res.count === 0) throw new NotFoundException('Session not found.');
    await this.activity.log(userId, 'SESSION_REVOKED', ctx, { sessionId });
    return { ok: true };
  }

  async revokeOthers(userId: string, currentSessionId: string, ctx: RequestContext, reason = 'user_revoked_others') {
    const res = await this.prisma.session.updateMany({
      where: { userId, id: { not: currentSessionId }, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    if (res.count > 0) await this.activity.log(userId, 'OTHER_SESSIONS_REVOKED', ctx, { count: res.count });
    return { revoked: res.count };
  }

  /** Housekeeping: drop expired sessions/tokens older than 7 days. */
  async purgeExpired() {
    const cutoff = new Date(Date.now() - 7 * 86_400_000);
    return this.prisma.session.deleteMany({ where: { expiresAt: { lt: cutoff } } });
  }
}
