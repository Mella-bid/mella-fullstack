import * as argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';
import { loadConfiguration } from '../config/configuration';
import { createPrismaClient } from './prisma.service';
import { seedRbac } from './rbac';

/**
 * DEMO / LOCAL TESTING ONLY. Creates the company's three starting sign-ins (one super admin, one
 * admin, one staff member), all sharing DEMO_PASSWORD. Safe to repeat: existing emails are skipped. Under NODE_ENV=production
 * (which the Docker image always uses) it refuses unless DEMO_SEED_CONFIRM=yes — never set that on a
 * real deployment.
 *   dev:              npm run seed:demo
 *   local container:  docker compose exec -e DEMO_SEED_CONFIRM=yes backend node dist/database/seed-demo.js
 *
 * | Email                       | Tier        | Access                                                  |
 * | --------------------------- | ----------- | ------------------------------------------------------- |
 * | superadmin@mella.test       | SUPER_ADMIN | Everything except hands-on money handling               |
 * | admin@mella.test            | ADMIN       | Staff, departments, auctions, approvals, tasks          |
 * | staff@mella.test            | STAFF       | Nothing yet: the admin assigns departments/permissions  |
 */
export const DEMO_PASSWORD = 'Mella-Demo-2026';

interface DemoAccount {
  email: string; phone: string; fullName: string; role: string;
  departments?: { key: string; position?: 'HEAD' | 'MEMBER' }[];
  permissions?: string[];
}

const ACCOUNTS: DemoAccount[] = [
  { email: 'superadmin@mella.test', phone: '0911700001', fullName: 'Demo Super Admin', role: 'SUPER_ADMIN' },
  { email: 'admin@mella.test', phone: '0911700002', fullName: 'Demo Admin', role: 'ADMIN' },
  { email: 'staff@mella.test', phone: '0911700011', fullName: 'Demo Staff', role: 'STAFF' },
];

async function main() {
  // The Docker image always runs with NODE_ENV=production, so a local stack must opt in explicitly.
  if (process.env.NODE_ENV === 'production' && process.env.DEMO_SEED_CONFIRM !== 'yes') {
    throw new Error('seed-demo creates accounts with a shared, published password. On a real deployment, never run it. For a local Docker stack, set DEMO_SEED_CONFIRM=yes.');
  }
  const config = loadConfiguration();
  const prisma = new PrismaClient({ adapter: createPrismaClient(config.databaseUrl) });
  try {
    await seedRbac(prisma);
    const passwordHash = await argon2.hash(DEMO_PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    for (const a of ACCOUNTS) {
      if (await prisma.user.findFirst({ where: { OR: [{ email: a.email }, { phone: `+251${a.phone.slice(1)}` }] } })) {
        console.log(`exists   ${a.email}`);
        continue;
      }
      const role = await prisma.role.findUniqueOrThrow({ where: { name: a.role } });
      const departments = [];
      for (const d of a.departments ?? []) {
        const dept = await prisma.department.findUnique({ where: { key: d.key } });
        if (dept) departments.push({ departmentId: dept.id, position: d.position ?? 'MEMBER' as const });
        else console.log(`  (department ${d.key} not found – skipped for ${a.email})`);
      }
      const perms = await prisma.permission.findMany({ where: { key: { in: a.permissions ?? [] } } });
      await prisma.user.create({
        data: {
          email: a.email, phone: `+251${a.phone.slice(1)}`, fullName: a.fullName, passwordHash,
          termsAcceptedAt: new Date(), mustChangePassword: false,
          profile: { create: {} },
          roles: { create: { roleId: role.id } },
          departmentMemberships: { create: departments },
          directPermissions: { create: perms.map((p) => ({ permissionId: p.id, reason: 'Demo account' })) },
        },
      });
      console.log(`created  ${a.email.padEnd(26)} ${a.role}`);
    }
    console.log(`\nAll demo accounts use the password: ${DEMO_PASSWORD}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
