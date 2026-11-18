import { Controller, Get } from '@nestjs/common';
import { RequirePermissions, Roles } from '../src/common/decorators';
import { createTestApp, registerAndSignIn, resetDb, TestApp } from './helpers';

/** Probe endpoints that exist only in tests, to prove the RBAC guards actually enforce. */
@Controller({ path: 'probe', version: '1' })
class ProbeController {
  @Get('admin') @Roles('ADMIN', 'SUPER_ADMIN') admin() { return { ok: true }; }
  @Get('manage-users') @RequirePermissions('users.manage') manageUsers() { return { ok: true }; }
  @Get('anyone') anyone() { return { ok: true }; }
}

describe('Authorization / RBAC (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp([ProbeController]); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  const grant = async (userId: string, role: string) => {
    const r = await t.prisma.role.findUniqueOrThrow({ where: { name: role } });
    await t.prisma.userRole.create({ data: { userId, roleId: r.id } });
  };

  it('seeds the platform roles and permissions on startup', async () => {
    const roles = await t.prisma.role.findMany({ select: { name: true } });
    expect(roles.map((r) => r.name).sort()).toEqual(['ADMIN', 'CUSTOMER', 'FINANCE_OFFICER', 'SUPER_ADMIN', 'SUPPORT_AGENT']);
  });

  it('gives every new account the CUSTOMER role only', async () => {
    const { agent } = await registerAndSignIn(t);
    const me = await agent.get('/api/v1/auth/me').expect(200);
    expect(me.body.user.roles).toEqual(['CUSTOMER']);
  });

  it('rejects anonymous users with 401', async () => {
    await t.agent().get('/api/v1/probe/admin').expect(401);
    await t.agent().get('/api/v1/probe/manage-users').expect(401);
  });

  it('rejects customers with 403 on role- and permission-protected routes', async () => {
    const { agent } = await registerAndSignIn(t);
    await agent.get('/api/v1/probe/anyone').expect(200);
    const res = await agent.get('/api/v1/probe/admin').expect(403);
    expect(res.body.message).toBe('You do not have access to this resource.');
    await agent.get('/api/v1/probe/manage-users').expect(403);
  });

  it('allows an ADMIN through role and permission checks', async () => {
    const { agent, user } = await registerAndSignIn(t);
    await grant(user.id, 'ADMIN');
    await agent.get('/api/v1/probe/admin').expect(200);
    await agent.get('/api/v1/probe/manage-users').expect(200);
  });

  it('enforces permissions separately from roles (SUPPORT_AGENT lacks users.manage)', async () => {
    const { agent, user } = await registerAndSignIn(t);
    await grant(user.id, 'SUPPORT_AGENT');
    await agent.get('/api/v1/probe/admin').expect(403);
    await agent.get('/api/v1/probe/manage-users').expect(403);
  });

  it('cannot self-assign roles through any public endpoint', async () => {
    const { agent } = await registerAndSignIn(t);
    await agent.patch('/api/v1/profile').send({ roles: ['SUPER_ADMIN'] }).expect(400);
    await agent.get('/api/v1/probe/admin').expect(403);
  });

  it('applies a role revocation on the very next request', async () => {
    const { agent, user } = await registerAndSignIn(t);
    await grant(user.id, 'ADMIN');
    await agent.get('/api/v1/probe/admin').expect(200);
    await t.prisma.userRole.deleteMany({ where: { userId: user.id, role: { name: 'ADMIN' } } });
    await agent.get('/api/v1/probe/admin').expect(403);
  });

  it('cuts off a suspended account immediately', async () => {
    const { agent, user } = await registerAndSignIn(t);
    await agent.get('/api/v1/auth/me').expect(200);
    await t.prisma.user.update({ where: { id: user.id }, data: { status: 'SUSPENDED' } });
    await agent.get('/api/v1/auth/me').expect(401);
  });
});
