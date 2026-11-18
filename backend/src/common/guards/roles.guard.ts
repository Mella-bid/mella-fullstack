import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../database/prisma.service';
import { PERMISSIONS_KEY, ROLES_KEY } from '../decorators';

/** Enforces @Roles(...) and @RequirePermissions(...) after authentication. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const roles = this.reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, targets);
    const permissions = this.reflector.getAllAndOverride<string[] | undefined>(PERMISSIONS_KEY, targets);
    if (!roles?.length && !permissions?.length) return true;

    const denied = new ForbiddenException('You do not have access to this resource.');
    const user = context.switchToHttp().getRequest().user;
    if (!user) throw denied;
    if (roles?.length && !roles.some((r) => user.roles.includes(r))) throw denied;
    if (permissions?.length) {
      const count = await this.prisma.rolePermission.count({
        where: { permission: { key: { in: permissions } }, role: { users: { some: { userId: user.id } } } },
      });
      if (count === 0) throw denied;
    }
    return true;
  }
}
