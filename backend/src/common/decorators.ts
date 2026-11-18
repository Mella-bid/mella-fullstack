import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AccessProfile } from '../access/access.types';

export const IS_PUBLIC = 'isPublic';
export const ROLES_KEY = 'roles';
export const PERMISSIONS_KEY = 'permissions';
export const ANY_PERMISSIONS_KEY = 'anyPermissions';
export const STAFF_ONLY_KEY = 'staffOnly';
export const RECENT_AUTH_KEY = 'recentAuth';
export const ALLOW_PENDING_PASSWORD_KEY = 'allowPendingPassword';

/** Opt a route out of the global JwtAuthGuard. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Requires at least one of the named roles. */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
/** Requires EVERY listed permission (from any source: role, department or direct grant). */
export const RequirePermissions = (...permissions: string[]) => SetMetadata(PERMISSIONS_KEY, permissions);
/** Requires AT LEAST ONE of the listed permissions. */
export const RequireAnyPermission = (...permissions: string[]) => SetMetadata(ANY_PERMISSIONS_KEY, permissions);
/** Admin workspace route: staff tier, `admin.access`, and no pending forced password change. */
export const StaffOnly = () => SetMetadata(STAFF_ONLY_KEY, true);
/** Sensitive action: the session must have re-entered its password within the re-auth window. */
export const RecentAuth = () => SetMetadata(RECENT_AUTH_KEY, true);
/** Lets a staff member with a forced password change still reach this route. */
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PENDING_PASSWORD_KEY, true);

export interface AuthUser {
  id: string;
  sessionId: string;
  email: string;
  roles: string[];
  fullName: string;
  reauthAt: Date | null;
  mustChangePassword: boolean;
}

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
}

/** The signed-in staff member performing an admin action, with their effective access. */
export interface Actor extends AccessProfile {
  id: string;
  fullName: string;
  sessionId: string;
  meta: RequestMeta;
}

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);

export function requestMeta(req: any): RequestMeta {
  const ua = req.headers?.['user-agent'];
  return { ip: req.ip ?? null, userAgent: ua ? String(ua).slice(0, 400) : null, requestId: req.requestId ?? null };
}

/** Only usable on routes guarded by @StaffOnly / permission decorators (the guard loads `req.access`). */
export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => {
  const req = ctx.switchToHttp().getRequest();
  if (!req.access) throw new Error('CurrentActor used on a route without access metadata');
  return { ...req.access, id: req.user.id, fullName: req.user.fullName, sessionId: req.user.sessionId, meta: requestMeta(req) };
});
