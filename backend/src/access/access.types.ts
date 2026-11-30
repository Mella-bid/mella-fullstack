import type { DepartmentPosition, RoleLevel } from '@prisma/client';

export interface DepartmentAccess {
  id: string;
  key: string;
  name: string;
  position: DepartmentPosition;
}

export interface AccessProfile {
  userId: string;
  level: RoleLevel;
  roles: string[];
  /** Effective permissions, after individual denials. */
  permissions: Set<string>;
  /** Permissions explicitly denied to this person (they win over roles and departments). */
  denied: Set<string>;
  /** Organisational groups only: membership never restricts what the permissions allow. */
  departments: DepartmentAccess[];
}

export const has = (a: Pick<AccessProfile, 'permissions'>, permission: string) => a.permissions.has(permission);
export const isMemberOf = (a: Pick<AccessProfile, 'departments'>, departmentId: string) => a.departments.some((d) => d.id === departmentId);
/** Admins and super admins see whole queues; staff see unassigned work and their own. */
export const seesWholeQueue = (a: Pick<AccessProfile, 'level'>) => a.level === 'ADMIN' || a.level === 'SUPER_ADMIN';
