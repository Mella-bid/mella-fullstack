import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../database/prisma.service';
import { IS_PUBLIC } from '../common/decorators';
import { ACCESS_COOKIE } from './cookies';

/**
 * Global guard. The access JWT only proves "this token was issued by us"; the session
 * row is checked on every request so revoking a session takes effect immediately.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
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

    req.user = {
      id: session.user.id,
      sessionId: session.id,
      email: session.user.email,
      roles: session.user.roles.map((r) => r.role.name),
    };
    return true;
  }
}
