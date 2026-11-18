import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../database/prisma.service';
import { IS_PUBLIC } from '../common/decorators';
import { AppConfig, CONFIG } from '../config/configuration';
import { ACCESS_COOKIE } from './cookies';

/** Activity is written back at most this often, so the idle timer stays accurate without a write per request. */
const TOUCH_EVERY_MS = 60_000;

/**
 * Global guard. The access JWT only proves "this token was issued by us"; the session
 * row is checked on every request so revoking a session takes effect immediately.
 * Staff sessions additionally expire after ADMIN_IDLE_MINUTES without activity.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()])) return true;

    const req = context.switchToHttp().getRequest();
    const unauthorized = () => new UnauthorizedException({ message: 'Please sign in to continue.', code: 'UNAUTHENTICATED' });
    const token: string | undefined = req.cookies?.[ACCESS_COOKIE];
    if (!token) throw unauthorized();

    let payload: { sub: string; sid: string };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException({ message: 'Your session needs refreshing.', code: 'TOKEN_EXPIRED' });
    }

    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      include: { user: { include: { roles: { include: { role: true } } } } },
    });
    if (
      !session || session.userId !== payload.sub || session.revokedAt || session.expiresAt <= new Date() ||
      session.user.status !== 'ACTIVE' || session.user.deletedAt
    ) throw unauthorized();

    const isStaff = session.user.roles.some((r) => r.role.level !== 'CUSTOMER');
    const idleMs = Date.now() - session.lastUsedAt.getTime();
    if (isStaff && idleMs > this.config.adminIdleMinutes * 60_000) {
      await this.prisma.session.updateMany({ where: { id: session.id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'idle_timeout' } });
      throw new UnauthorizedException({ message: 'You were signed out after a period of inactivity.', code: 'SESSION_EXPIRED' });
    }
    if (idleMs > TOUCH_EVERY_MS) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
    }

    req.user = {
      id: session.user.id,
      sessionId: session.id,
      email: session.user.email,
      fullName: session.user.fullName,
      roles: session.user.roles.map((r) => r.role.name),
      reauthAt: session.reauthAt,
      mustChangePassword: session.user.mustChangePassword,
    };
    return true;
  }
}
