import { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { loadConfiguration } from '../src/config/configuration';
import { PrismaService } from '../src/database/prisma.service';
import { seedRbac } from '../src/database/rbac';
import { hashPassword } from '../src/auth/auth.service';

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  server: any;
  agent: () => ReturnType<typeof request.agent>;
  close: () => Promise<void>;
}

export async function createTestApp(extraControllers: Type<unknown>[] = []): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule], controllers: extraControllers }).compile();
  const app = moduleRef.createNestApplication({ logger: false, rawBody: true });
  configureApp(app, loadConfiguration());
  await app.init();
  const prisma = app.get(PrismaService);
  const server = app.getHttpServer();
  return { app, prisma, server, agent: () => request.agent(server), close: () => app.close() };
}

/** Wipes every table (append-only triggers do not fire on TRUNCATE) and re-seeds the RBAC catalogue. */
export async function resetDb(prisma: PrismaService) {
  await prisma.$executeRawUnsafe('TRUNCATE "User", "ActivityLog", "LoginThrottle", "Department", "Role", "Permission", "AuctionCategory", "SystemSetting" RESTART IDENTITY CASCADE');
  await seedRbac(prisma);
}

/** Switches strict separation of duties on (the default after resetDb is flexible). */
export async function strictMode(prisma: PrismaService, strict = true) {
  await prisma.systemSetting.upsert({ where: { key: 'access.strictSeparation' }, update: { value: strict }, create: { key: 'access.strictSeparation', value: strict } });
}

let counter = 0;
export function newUserPayload(overrides: Record<string, unknown> = {}) {
  counter += 1;
  const n = String(10_000_000 + counter).slice(-8);
  return {
    fullName: `Test User ${counter}`,
    email: `user${counter}@example.com`,
    phone: `09${n}`,
    telegramUsername: `test_user_${counter}_x`,
    password: 'Sup3rSecret-pass',
    confirmPassword: 'Sup3rSecret-pass',
    acceptTerms: true,
    ...overrides,
  };
}

export function cookiesFrom(res: request.Response): string[] {
  const h = res.headers['set-cookie'] as unknown as string[] | string | undefined;
  return !h ? [] : Array.isArray(h) ? h : [h];
}

export function cookieValue(res: request.Response, name: string): string | undefined {
  const c = cookiesFrom(res).find((x) => x.startsWith(`${name}=`));
  return c ? c.split(';')[0].slice(name.length + 1) : undefined;
}

/** Registers a user on a fresh agent and returns the signed-in agent plus the payload. */
export async function registerAndSignIn(t: TestApp, overrides: Record<string, unknown> = {}) {
  const payload = newUserPayload(overrides);
  const agent = t.agent();
  const res = await agent.post('/api/v1/auth/register').send(payload);
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, payload, user: res.body.user as { id: string }, res };
}

export const STAFF_PASSWORD = 'Staff-pass-2026x';

export interface StaffOptions {
  role?: string;
  departments?: { key: string; position?: 'HEAD' | 'MEMBER' }[];
  permissions?: string[];
  mustChangePassword?: boolean;
  /** Re-enter the password right after signing in so @RecentAuth routes are open. */
  reauth?: boolean;
  name?: string;
}

/** Creates a staff account directly in the database, then signs it in through the real API. */
export async function createStaff(t: TestApp, opts: StaffOptions = {}) {
  const n = ++counter; // captured before any await: helpers run in parallel
  const role = await t.prisma.role.findUniqueOrThrow({ where: { name: opts.role ?? 'STAFF' } });
  const user = await t.prisma.user.create({
    data: {
      fullName: opts.name ?? `Staff ${n}`,
      email: `staff${n}@mella.test`,
      phone: `+2519${String(20_000_000 + n).slice(-8)}`,
      passwordHash: await hashPassword(STAFF_PASSWORD),
      termsAcceptedAt: new Date(),
      mustChangePassword: opts.mustChangePassword ?? false,
      profile: { create: {} },
      roles: { create: { roleId: role.id } },
    },
  });
  for (const d of opts.departments ?? []) {
    const dept = await t.prisma.department.findUniqueOrThrow({ where: { key: d.key } });
    await t.prisma.departmentMember.create({ data: { departmentId: dept.id, userId: user.id, position: d.position ?? 'MEMBER' } });
  }
  for (const key of opts.permissions ?? []) {
    const p = await t.prisma.permission.findUniqueOrThrow({ where: { key } });
    await t.prisma.userPermission.create({ data: { userId: user.id, permissionId: p.id, reason: 'test grant' } });
  }
  const agent = t.agent();
  const res = await agent.post('/api/v1/auth/login').send({ identifier: user.email, password: STAFF_PASSWORD });
  if (res.status !== 200) throw new Error(`staff login failed: ${res.status} ${JSON.stringify(res.body)}`);
  if (opts.reauth !== false && !opts.mustChangePassword) {
    const r = await agent.post('/api/v1/admin/reauth').send({ password: STAFF_PASSWORD });
    if (r.status !== 200) throw new Error(`reauth failed: ${r.status} ${JSON.stringify(r.body)}`);
  }
  return { agent, user };
}

/** A tiny buffer with PNG magic bytes – enough for the server-side image sniffer. */
export const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);

export function auctionPayload(overrides: Record<string, unknown> = {}) {
  const startsAt = new Date(Date.now() + 3_600_000);
  return {
    title: 'Espresso machine',
    summary: 'A barely used two-group espresso machine.',
    description: 'Commercial espresso machine in very good condition, serviced last month.',
    condition: 'LIKE_NEW',
    specifications: [{ label: 'Brand', value: 'Generic' }],
    startingBid: 3000,
    minIncrement: 100,
    registrationFee: 250,
    registrationGoal: 1,
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 2 * 3_600_000).toISOString(),
    ...overrides,
  };
}

let refCounter = 0;
/** A unique, plausible Telebirr reference. */
export const telebirrRef = () => `CHK${String(++refCounter).padStart(3, '0')}A${Date.now().toString(36).toUpperCase().slice(-5)}`;
