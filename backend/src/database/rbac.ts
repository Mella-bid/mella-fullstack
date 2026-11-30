import { PrismaClient } from '@prisma/client';
import { DEPARTMENTS, DEPARTMENTS_SEEDED_KEY, PERMISSIONS, ROLE_NAMES, SYSTEM_ROLES } from '../access/catalog';

/** Kept for existing imports: the system role names. */
export const ROLES = ROLE_NAMES;

/**
 * Idempotent: runs on every API start so a fresh database always has its permission catalogue,
 * system roles and departments.
 *  - System roles are reset to exactly the catalogue's permissions (they are not editable).
 *  - The starting departments are created once, on a fresh database. After that they belong to the
 *    admins: later changes, and deletions, are never overwritten.
 *  - Permissions removed from the catalogue are deleted (with their grants).
 */
export async function seedRbac(prisma: PrismaClient) {
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: p.key },
      update: { description: p.description, domain: p.domain, sensitive: !!p.sensitive },
      create: { key: p.key, description: p.description, domain: p.domain, sensitive: !!p.sensitive },
    });
  }
  await prisma.permission.deleteMany({ where: { key: { notIn: PERMISSIONS.map((p) => p.key) } } });
  const perms = new Map((await prisma.permission.findMany()).map((p) => [p.key, p.id]));

  for (const def of SYSTEM_ROLES) {
    const role = await prisma.role.upsert({
      where: { name: def.name },
      update: { description: def.description, level: def.level, isSystem: true },
      create: { name: def.name, description: def.description, level: def.level, isSystem: true },
    });
    const wanted = def.permissions.map((k) => perms.get(k)!).filter(Boolean);
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id, permissionId: { notIn: wanted } } });
    await prisma.rolePermission.createMany({ data: wanted.map((permissionId) => ({ roleId: role.id, permissionId })), skipDuplicates: true });
  }

  if (await prisma.systemSetting.findUnique({ where: { key: DEPARTMENTS_SEEDED_KEY } })) return;
  for (const d of DEPARTMENTS) {
    if (await prisma.department.findUnique({ where: { key: d.key } })) continue;
    await prisma.department.create({
      data: {
        key: d.key, name: d.name, description: d.description, isSystem: true,
        permissions: { create: d.defaults.map((k) => ({ permissionId: perms.get(k)! })) },
      },
    });
  }
  await prisma.systemSetting.create({ data: { key: DEPARTMENTS_SEEDED_KEY, value: true } });
}
