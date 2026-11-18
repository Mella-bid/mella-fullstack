import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccessService } from '../../access/access.service';
import { AppConfig, CONFIG } from '../../config/configuration';
import {
  ALLOW_PENDING_PASSWORD_KEY, ANY_PERMISSIONS_KEY, AuthUser, PERMISSIONS_KEY, RECENT_AUTH_KEY, ROLES_KEY, STAFF_ONLY_KEY,
} from '../decorators';

/**
 * Global authorisation guard (runs after JwtAuthGuard). Enforces @Roles, @RequirePermissions,
 * @RequireAnyPermission, @StaffOnly and @RecentAuth. Effective access is recomputed from the
 * database on every request, so revoking a role, department or grant takes effect immediately.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: AccessService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const get = <T>(key: string) => this.reflector.getAllAndOverride<T | undefined>(key, targets);
    const roles = get<string[]>(ROLES_KEY);
    const all = get<string[]>(PERMISSIONS_KEY);
    const any = get<string[]>(ANY_PERMISSIONS_KEY);
    const staffOnly = get<boolean>(STAFF_ONLY_KEY);
    const recentAuth = get<boolean>(RECENT_AUTH_KEY);
    if (!roles?.length && !all?.length && !any?.length && !staffOnly && !recentAuth) return true;

    const denied = () => new ForbiddenException({ message: 'You do not have access to this resource.', code: 'FORBIDDEN' });
    const req = context.switchToHttp().getRequest();
    const user: AuthUser | undefined = req.user;
    if (!user) throw denied();

    const profile = req.access ?? (req.access = await this.access.profile(user.id));

    if (staffOnly || all?.length || any?.length) {
      // Every permission-gated route is an admin route: customers are refused outright.
      if (profile.level === 'CUSTOMER' || !profile.permissions.has('admin.access')) throw denied();
      if (user.mustChangePassword && !get<boolean>(ALLOW_PENDING_PASSWORD_KEY)) {
        throw new ForbiddenException({ message: 'Set a new password before using the admin workspace.', code: 'PASSWORD_CHANGE_REQUIRED' });
      }
    }
    if (roles?.length && !roles.some((r) => profile.roles.includes(r))) throw denied();
    if (all?.length && !all.every((p) => profile.permissions.has(p))) throw denied();
    if (any?.length && !any.some((p) => profile.permissions.has(p))) throw denied();

    if (recentAuth) {
      const windowMs = this.config.reauthWindowMinutes * 60_000;
      if (!user.reauthAt || Date.now() - new Date(user.reauthAt).getTime() > windowMs) {
        throw new ForbiddenException({ message: 'Confirm your password to continue with this action.', code: 'REAUTH_REQUIRED' });
      }
    }
    return true;
  }
}
