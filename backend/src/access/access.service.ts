import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, RoleLevel } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CONFLICTING, LEVEL_RANK, PERMISSION_BY_KEY, STRICT_SEPARATION_KEY, withDependents, withRequirements } from './catalog';
import { AccessProfile } from './access.types';

type Db = PrismaService | Prisma.TransactionClient;

/**
 * Computes a user's effective access:
 *   (role permissions ∪ department permissions ∪ individual ALLOW grants) − individual DENY overrides.
 * Departments only bundle permissions; membership never limits anything else a person may do.
 * Called once per request by the guard (results are cached on the request object), and inside
 * transactions after every access change to enforce separation-of-duties rules.
 */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  async profile(userId: string, db: Db = this.prisma): Promise<AccessProfile> {
    const now = new Date();
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        roles: { select: { role: { select: { name: true, level: true, permissions: { select: { permission: { select: { key: true } } } } } } } },
        departmentMemberships: {
          where: { department: { isActive: true } },
          select: { position: true, department: { select: { id: true, key: true, name: true, permissions: { select: { permission: { select: { key: true } } } } } } },
        },
        directPermissions: {
          where: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          select: { effect: true, permission: { select: { key: true } } },
        },
      },
    });
    if (!user) return { userId, level: 'CUSTOMER', roles: [], permissions: new Set(), denied: new Set(), departments: [] };

    let level: RoleLevel = 'CUSTOMER';
    const permissions = new Set<string>();
    const denied = new Set<string>();
    for (const { role } of user.roles) {
      if (LEVEL_RANK[role.level] > LEVEL_RANK[level]) level = role.level;
      role.permissions.forEach((p) => permissions.add(p.permission.key));
    }
    // Customers never carry admin powers, even if a stray grant exists.
    if (level !== 'CUSTOMER') {
      for (const m of user.departmentMemberships) m.department.permissions.forEach((p) => permissions.add(p.permission.key));
      for (const d of user.directPermissions) (d.effect === 'DENY' ? denied : permissions).add(d.permission.key);
      // Linked permissions travel together: anything granted brings what it requires...
      withRequirements([...permissions]).forEach((k) => permissions.add(k));
      // ...and a denial wins over every other source, taking what depends on it along.
      // Workspace access itself is controlled by the account tier and status.
      denied.delete('admin.access');
      withDependents([...denied]).forEach((k) => permissions.delete(k));
    }
    return {
      userId,
      level,
      roles: user.roles.map((r) => r.role.name),
      permissions,
      denied,
      departments: level === 'CUSTOMER' ? [] : user.departmentMemberships.map((m) => ({ id: m.department.id, key: m.department.key, name: m.department.name, position: m.position })),
    };
  }

  /** True when strict separation of duties is switched on (off by default: flexible mode). */
  async strictSeparation(db: Db = this.prisma): Promise<boolean> {
    const row = await db.systemSetting.findUnique({ where: { key: STRICT_SEPARATION_KEY } });
    return row?.value === true;
  }

  /** Strict mode only: throws SOD_CONFLICT if any of these users would hold a conflicting pair of permissions. */
  async assertNoConflicts(userIds: string[], db: Db) {
    if (!(await this.strictSeparation(db))) return;
    for (const id of new Set(userIds)) {
      const p = await this.profile(id, db);
      for (const [a, b] of CONFLICTING) {
        if (p.permissions.has(a) && p.permissions.has(b)) {
          throw new ForbiddenException({
            message: `Separation of duties: one person cannot hold both “${PERMISSION_BY_KEY.get(a)?.description}” and “${PERMISSION_BY_KEY.get(b)?.description}”.`,
            code: 'SOD_CONFLICT',
          });
        }
      }
    }
  }
}
