import { createStaff, createTestApp, registerAndSignIn, resetDb, STAFF_PASSWORD, strictMode, TestApp } from './helpers';

/**
 * Backend-enforced RBAC for the admin workspace: tiers, departments, direct grants,
 * separation of duties, re-authentication and privilege-escalation prevention.
 */
describe('Admin access control (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  const dept = (key: string) => t.prisma.department.findUniqueOrThrow({ where: { key } });
  const role = (name: string) => t.prisma.role.findUniqueOrThrow({ where: { name } });

  describe('tiers and the admin workspace', () => {
    it('refuses customers on every admin route', async () => {
      const { agent } = await registerAndSignIn(t);
      for (const path of ['/api/v1/admin/me', '/api/v1/admin/dashboard', '/api/v1/admin/payments', '/api/v1/admin/staff', '/api/v1/admin/auctions']) {
        await agent.get(path).expect(403);
      }
    });

    it('ignores stray permission grants on customer accounts', async () => {
      const { agent, user } = await registerAndSignIn(t);
      const p = await t.prisma.permission.findUniqueOrThrow({ where: { key: 'payments.read' } });
      await t.prisma.userPermission.create({ data: { userId: user.id, permissionId: p.id } });
      await agent.get('/api/v1/admin/payments').expect(403);
    });

    it('lets plain staff in, but only to what they were explicitly given', async () => {
      const { agent } = await createStaff(t);
      const me = await agent.get('/api/v1/admin/me').expect(200);
      expect(me.body.level).toBe('STAFF');
      expect(me.body.permissions).toEqual(['admin.access']);
      await agent.get('/api/v1/admin/payments').expect(403);
      await agent.get('/api/v1/admin/staff').expect(403);
      await agent.post('/api/v1/admin/auctions').send({}).expect(403);
    });

    it('forces a new password before the workspace opens', async () => {
      const { agent } = await createStaff(t, { departments: [{ key: 'FINANCE' }], mustChangePassword: true });
      await agent.get('/api/v1/admin/me').expect(200);
      const res = await agent.get('/api/v1/admin/payments').expect(403);
      expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
      await agent.post('/api/v1/profile/password').send({ currentPassword: STAFF_PASSWORD, newPassword: 'Brand-new-pass-9', confirmPassword: 'Brand-new-pass-9' }).expect(200);
      await agent.get('/api/v1/admin/payments').expect(200);
    });

    it('caps staff sessions even when "remember me" is ticked', async () => {
      const { user } = await createStaff(t);
      const agent = t.agent();
      await agent.post('/api/v1/auth/login').send({ identifier: user.email, password: STAFF_PASSWORD, rememberMe: true }).expect(200);
      const s = await t.prisma.session.findFirstOrThrow({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
      expect(s.rememberMe).toBe(false);
      expect(s.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(8 * 3_600_000 + 5_000);
    });

    it('signs staff out after the idle timeout', async () => {
      const { agent, user } = await createStaff(t);
      await t.prisma.session.updateMany({ where: { userId: user.id }, data: { lastUsedAt: new Date(Date.now() - 31 * 60_000) } });
      const res = await agent.get('/api/v1/admin/me').expect(401);
      expect(res.body.code).toBe('SESSION_EXPIRED');
    });

    it('keeps staff out of auctions as bidders', async () => {
      const { agent } = await createStaff(t);
      const a = await t.prisma.auction.create({
        data: { title: 'x', summary: 'x', description: 'x', startingBid: 10, minIncrement: 1, registrationFee: 0, registrationGoal: 1, startsAt: new Date(Date.now() + 3_600_000), endsAt: new Date(Date.now() + 7_200_000), status: 'PUBLISHED', createdById: (await t.prisma.user.findFirstOrThrow()).id },
      });
      const res = await agent.post(`/api/v1/auctions/${a.id}/register`).expect(403);
      expect(res.body.code).toBe('STAFF_CANNOT_BID');
    });
  });

  describe('departments grant and remove powers immediately', () => {
    it('inherits department permissions and loses them on removal', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const { agent, user } = await createStaff(t);
      const auctions = await dept('AUCTIONS');
      await agent.get('/api/v1/admin/auctions').expect(403);
      await sa.agent.post(`/api/v1/admin/departments/${auctions.id}/members`).send({ userId: user.id, position: 'MEMBER' }).expect(201);
      await agent.get('/api/v1/admin/auctions').expect(200);
      await sa.agent.delete(`/api/v1/admin/departments/${auctions.id}/members/${user.id}`).expect(200);
      await agent.get('/api/v1/admin/auctions').expect(403);
    });

    it('lets a department hold permissions from any area', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const reports = await dept('REPORTS');
      const member = await createStaff(t, { departments: [{ key: 'REPORTS' }] });
      await member.agent.get('/api/v1/admin/payments').expect(403);
      await sa.agent.put(`/api/v1/admin/departments/${reports.id}/permissions`).send({ permissions: ['reports.read', 'payments.read', 'auctions.read'] }).expect(200);
      await member.agent.get('/api/v1/admin/payments').expect(200);
      await member.agent.get('/api/v1/admin/auctions').expect(200);
    });

    it('gives department heads no extra powers: positions are labels only', async () => {
      const head = await createStaff(t, { departments: [{ key: 'SUPPORT', position: 'HEAD' }] });
      const staff = await createStaff(t);
      const support = await dept('SUPPORT');
      await head.agent.post(`/api/v1/admin/departments/${support.id}/members`).send({ userId: staff.user.id, position: 'MEMBER' }).expect(403);
      await head.agent.post('/api/v1/admin/tasks').send({ title: 'Head task', description: 'Should need tasks.manage', departmentId: support.id }).expect(403);
    });

    it('keeps super admins out of operational departments (oversight only)', async () => {
      const sa1 = await createStaff(t, { role: 'SUPER_ADMIN' });
      const sa2 = await createStaff(t, { role: 'SUPER_ADMIN' });
      const finance = await dept('FINANCE');
      const res = await sa1.agent.post(`/api/v1/admin/departments/${finance.id}/members`).send({ userId: sa2.user.id, position: 'MEMBER' }).expect(403);
      expect(res.body.code).toBe('SUPER_ADMIN_OVERSIGHT');
    });
  });

  describe('privilege escalation prevention', () => {
    it('refuses every change to your own access', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const finance = await dept('FINANCE');
      const admin = await role('ADMIN');
      for (const res of [
        await sa.agent.post(`/api/v1/admin/staff/${sa.user.id}/permissions`).send({ permission: 'payments.verify', reason: 'testing self grant' }),
        await sa.agent.post(`/api/v1/admin/staff/${sa.user.id}/roles`).send({ roleId: admin.id }),
        await sa.agent.post(`/api/v1/admin/departments/${finance.id}/members`).send({ userId: sa.user.id, position: 'HEAD' }),
        await sa.agent.patch(`/api/v1/admin/staff/${sa.user.id}/status`).send({ status: 'SUSPENDED', reason: 'testing self suspend' }),
      ]) {
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('SELF_ACTION_FORBIDDEN');
      }
    });

    it('never hands out system-only permissions', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const { user } = await createStaff(t);
      const res = await sa.agent.post(`/api/v1/admin/staff/${user.id}/permissions`).send({ permission: 'roles.manage', reason: 'should be refused' }).expect(403);
      expect(res.body.code).toBe('SYSTEM_PERMISSION');
      const role = await sa.agent.post('/api/v1/admin/roles').send({ name: 'SNEAKY_ROLE', description: 'tries to copy governance', level: 'STAFF', permissions: ['roles.manage'] }).expect(403);
      expect(role.body.code).toBe('SYSTEM_PERMISSION');
    });

    it('enforces separation of duties across every source of a permission (strict mode)', async () => {
      await strictMode(t.prisma);
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const { user } = await createStaff(t, { departments: [{ key: 'FINANCE' }] }); // has payments.verify + refunds.process
      const res = await sa.agent.post(`/api/v1/admin/staff/${user.id}/permissions`).send({ permission: 'refunds.approve', reason: 'conflicts with verify' }).expect(403);
      expect(res.body.code).toBe('SOD_CONFLICT');
      const approver = await createStaff(t, { permissions: ['refunds.approve'] });
      const finance = await dept('FINANCE');
      const join = await sa.agent.post(`/api/v1/admin/departments/${finance.id}/members`).send({ userId: approver.user.id, position: 'MEMBER' }).expect(403);
      expect(join.body.code).toBe('SOD_CONFLICT');
      expect(await t.prisma.departmentMember.count({ where: { userId: approver.user.id } })).toBe(0);
    });

    it('requires a fresh password confirmation for sensitive changes', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN', reauth: false });
      const staffRole = await role('STAFF');
      const payload = { fullName: 'New Hire', email: 'hire@mella.test', phone: '0911000111', temporaryPassword: 'Temp-pass-12345', roleId: staffRole.id };
      const res = await sa.agent.post('/api/v1/admin/staff').send(payload).expect(403);
      expect(res.body.code).toBe('REAUTH_REQUIRED');
      await sa.agent.post('/api/v1/admin/reauth').send({ password: 'wrong-password-1' }).expect(401);
      await sa.agent.post('/api/v1/admin/reauth').send({ password: STAFF_PASSWORD }).expect(200);
      const created = await sa.agent.post('/api/v1/admin/staff').send(payload).expect(201);
      const u = await t.prisma.user.findUniqueOrThrow({ where: { id: created.body.id } });
      expect(u.mustChangePassword).toBe(true);
    });

    it('resets a colleague\u2019s forgotten password: admins for staff, super admins for admins', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const admin = await createStaff(t, { role: 'ADMIN' });
      const staff = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
      const { user: customer } = await registerAndSignIn(t);
      const body = { temporaryPassword: 'Temp-pass-12345', reason: 'Forgot their password' };
      const reset = (by: typeof sa, id: string) => by.agent.post(`/api/v1/admin/staff/${id}/password`).send(body);

      await reset(staff, admin.user.id).expect(403);
      await reset(admin, sa.user.id).expect(403);
      await reset(admin, admin.user.id).expect(403);
      await reset(admin, customer.id).expect(404);
      const peer = await createStaff(t, { role: 'ADMIN' });
      expect((await reset(admin, peer.user.id).expect(403)).body.code).toBe('TARGET_OUTRANKS_YOU');

      await reset(admin, staff.user.id).expect(200);
      await staff.agent.get('/api/v1/admin/me').expect(401); // signed out everywhere
      await t.agent().post('/api/v1/auth/login').send({ identifier: staff.user.email, password: STAFF_PASSWORD }).expect(401);
      const again = t.agent();
      await again.post('/api/v1/auth/login').send({ identifier: staff.user.email, password: body.temporaryPassword }).expect(200);
      expect((await again.get('/api/v1/admin/payments').expect(403)).body.code).toBe('PASSWORD_CHANGE_REQUIRED');
      await again.post('/api/v1/profile/password').send({ currentPassword: body.temporaryPassword, newPassword: 'My-own-pass-678', confirmPassword: 'My-own-pass-678' }).expect(200);
      await again.get('/api/v1/admin/payments').expect(200);

      await reset(sa, admin.user.id).expect(200);
      const log = await t.prisma.auditLog.findMany({ where: { action: 'staff.password_reset' } });
      expect(log).toHaveLength(2);
      expect(JSON.stringify(log)).not.toContain(body.temporaryPassword);
    });

    it('lets admins create staff but never administrators, and never change tiers', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const target = await createStaff(t);
      const staffRole = await role('STAFF');
      await admin.agent.post('/api/v1/admin/staff').send({ fullName: 'X Y', email: 'x@mella.test', phone: '0911000222', temporaryPassword: 'Temp-pass-12345', roleId: staffRole.id }).expect(201);
      const res = await admin.agent.post('/api/v1/admin/staff').send({ fullName: 'Z W', email: 'z@mella.test', phone: '0911000333', temporaryPassword: 'Temp-pass-12345', roleId: (await role('ADMIN')).id }).expect(403);
      expect(res.body.code).toBe('BEYOND_AUTHORITY');
      await admin.agent.post(`/api/v1/admin/staff/${target.user.id}/roles`).send({ roleId: (await role('ADMIN')).id }).expect(403);
      await admin.agent.post(`/api/v1/admin/staff/${target.user.id}/permissions`).send({ permission: 'payments.read', reason: 'needs to see payments' }).expect(201);
    });

    it('does not let customers be promoted into staff', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const { user } = await registerAndSignIn(t);
      await sa.agent.post(`/api/v1/admin/staff/${user.id}/roles`).send({ roleId: (await role('STAFF')).id }).expect(404);
    });

    it('custom roles work, are scoped, and system roles stay fixed', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const created = await sa.agent.post('/api/v1/admin/roles').send({ name: 'PAYMENT_READER', description: 'Read-only payments', level: 'STAFF', permissions: ['payments.read'] }).expect(201);
      const { agent, user } = await createStaff(t);
      await agent.get('/api/v1/admin/payments').expect(403);
      await sa.agent.post(`/api/v1/admin/staff/${user.id}/roles`).send({ roleId: created.body.id }).expect(201);
      await agent.get('/api/v1/admin/payments').expect(200);
      await sa.agent.patch(`/api/v1/admin/roles/${(await role('ADMIN')).id}`).send({ permissions: ['payments.read'] }).expect(403);
    });

    it('takes revoked direct grants away on the next request', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const { agent, user } = await createStaff(t);
      await sa.agent.post(`/api/v1/admin/staff/${user.id}/permissions`).send({ permission: 'reports.read', reason: 'monthly report' }).expect(201);
      await agent.get('/api/v1/admin/reports/summary').expect(200);
      await sa.agent.delete(`/api/v1/admin/staff/${user.id}/permissions/reports.read`).expect(200);
      await agent.get('/api/v1/admin/reports/summary').expect(403);
    });

    it('expires time-limited grants automatically', async () => {
      const { agent, user } = await createStaff(t, { permissions: ['reports.read'] });
      await agent.get('/api/v1/admin/reports/summary').expect(200);
      await t.prisma.userPermission.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      await agent.get('/api/v1/admin/reports/summary').expect(403);
    });

    it('suspending a staff member cuts their session at once', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const victim = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
      await victim.agent.get('/api/v1/admin/payments').expect(200);
      await sa.agent.patch(`/api/v1/admin/staff/${victim.user.id}/status`).send({ status: 'SUSPENDED', reason: 'investigation' }).expect(200);
      await victim.agent.get('/api/v1/admin/payments').expect(401);
    });
  });

  describe('audit trail', () => {
    it('records governance actions with actor, before/after, and refuses edits or deletes', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const { user } = await createStaff(t);
      await sa.agent.post(`/api/v1/admin/staff/${user.id}/permissions`).send({ permission: 'reports.read', reason: 'quarterly review' }).expect(201);
      const log = await sa.agent.get('/api/v1/admin/audit-log?action=permission.granted').expect(200);
      expect(log.body.items[0]).toMatchObject({ action: 'permission.granted', entityId: user.id, actor: { id: sa.user.id } });
      expect(log.body.items[0].after).toMatchObject({ permission: 'reports.read' });

      const id = log.body.items[0].id;
      await expect(t.prisma.auditLog.update({ where: { id }, data: { action: 'tampered' } })).rejects.toThrow(/append-only/);
      await expect(t.prisma.auditLog.delete({ where: { id } })).rejects.toThrow(/append-only/);
    });

    it('is readable only with audit.read', async () => {
      const staff = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
      await staff.agent.get('/api/v1/admin/audit-log').expect(403);
      const admin = await createStaff(t, { role: 'ADMIN' });
      await admin.agent.get('/api/v1/admin/audit-log').expect(200);
    });
  });
});
