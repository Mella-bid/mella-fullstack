import * as argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';
import { loadConfiguration } from '../config/configuration';
import { createPrismaClient } from './prisma.service';
import { ROLES, seedRbac } from './rbac';

/**
 * Optional bootstrap: creates a first SUPER_ADMIN when SEED_ADMIN_EMAIL,
 * SEED_ADMIN_PHONE and SEED_ADMIN_PASSWORD are all set. Roles are also seeded
 * automatically whenever the API starts, so this script is only for the admin.
 *   dev:       npm run prisma:seed
 *   container: docker compose exec backend node dist/database/seed.js
 */
async function main() {
  const config = loadConfiguration();
  const prisma = new PrismaClient({ adapter: createPrismaClient(config.databaseUrl) });
  try {
    await seedRbac(prisma);
    const { SEED_ADMIN_EMAIL: email, SEED_ADMIN_PHONE: phone, SEED_ADMIN_PASSWORD: password } = process.env;
    if (!email || !phone || !password) {
      console.log('Roles seeded. Set SEED_ADMIN_EMAIL, SEED_ADMIN_PHONE and SEED_ADMIN_PASSWORD to also create an admin.');
      return;
    }
    if (await prisma.user.findUnique({ where: { email: email.toLowerCase() } })) {
      console.log('Admin already exists – nothing to do.');
      return;
    }
    const role = await prisma.role.findUniqueOrThrow({ where: { name: ROLES.SUPER_ADMIN } });
    await prisma.user.create({
      data: {
        email: email.toLowerCase(),
        phone,
        fullName: 'Mella Administrator',
        passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
        termsAcceptedAt: new Date(),
        profile: { create: {} },
        roles: { create: { roleId: role.id } },
      },
    });
    console.log(`Created super admin ${email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
