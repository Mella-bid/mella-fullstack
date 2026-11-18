import { PrismaClient } from '@prisma/client';

export const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  FINANCE_OFFICER: 'FINANCE_OFFICER',
  SUPPORT_AGENT: 'SUPPORT_AGENT',
  CUSTOMER: 'CUSTOMER',
} as const;

const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  'users.read': 'View user accounts',
  'users.manage': 'Suspend, reactivate and edit user accounts',
  'roles.manage': 'Assign and revoke roles',
  'audit.read': 'Read account activity logs',
  'notifications.broadcast': 'Send notifications to many users',
};

const ROLE_DEFS: Record<string, { description: string; permissions: string[] }> = {
  SUPER_ADMIN: { description: 'Full platform control', permissions: ['users.read', 'users.manage', 'roles.manage', 'audit.read', 'notifications.broadcast'] },
  ADMIN: { description: 'Day-to-day platform administration', permissions: ['users.read', 'users.manage', 'audit.read', 'notifications.broadcast'] },
  FINANCE_OFFICER: { description: 'Verifies and reconciles payments', permissions: ['users.read'] },
  SUPPORT_AGENT: { description: 'Helps customers with their accounts', permissions: ['users.read'] },
  CUSTOMER: { description: 'Registered customer', permissions: [] },
};

/** Idempotent: runs on every API start so a fresh database always has its roles. */
export async function seedRbac(prisma: PrismaClient) {
  for (const [key, description] of Object.entries(PERMISSION_DESCRIPTIONS)) {
    await prisma.permission.upsert({ where: { key }, update: { description }, create: { key, description } });
  }
  for (const [name, def] of Object.entries(ROLE_DEFS)) {
    const role = await prisma.role.upsert({ where: { name }, update: { description: def.description }, create: { name, description: def.description } });
    for (const key of def.permissions) {
      const permission = await prisma.permission.findUniqueOrThrow({ where: { key } });
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
}
