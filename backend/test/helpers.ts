import { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { loadConfiguration } from '../src/config/configuration';
import { PrismaService } from '../src/database/prisma.service';

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  server: any;
  agent: () => ReturnType<typeof request.agent>;
  close: () => Promise<void>;
}

export async function createTestApp(extraControllers: Type<unknown>[] = []): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule], controllers: extraControllers }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app, loadConfiguration());
  await app.init();
  const prisma = app.get(PrismaService);
  const server = app.getHttpServer();
  return { app, prisma, server, agent: () => request.agent(server), close: () => app.close() };
}

export async function resetDb(prisma: PrismaService) {
  await prisma.$executeRawUnsafe('TRUNCATE "User", "ActivityLog" RESTART IDENTITY CASCADE');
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
