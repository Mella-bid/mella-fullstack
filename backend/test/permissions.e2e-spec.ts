import { seedRbac } from '../src/database/rbac';
import { auctionPayload, createStaff, createTestApp, PNG, registerAndSignIn, resetDb, strictMode, telebirrRef, TestApp } from './helpers';

/**
 * The flexible permission model: departments are organisational groups whose permissions members
 * inherit; individual grants and denials adjust one person; tasks cross department lines without
 * granting anything; admins delegate only within their authority; separation of duties still holds.
 */
describe('Flexible permissions (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  const dept = (key: string) => t.prisma.department.findUniqueOrThrow({ where: { key } });
  const role = (name: string) => t.prisma.role.findUniqueOrThrow({ where: { name } });
  const grant = (agent: ReturnType<TestApp['agent']>, userId: string, permission: string, effect: 'ALLOW' | 'DENY' = 'ALLOW') =>
    agent.post(`/api/v1/admin/staff/${userId}/permissions`).send({ permission, effect, reason: `test ${effect.toLowerCase()} ${permission}` });

  describe('inheritance and individual overrides', () => {
    it('adds individual grants on top of department permissions and lets a denial win over both', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const staff = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
      await staff.agent.get('/api/v1/admin/payments').expect(200);
      await staff.agent.get('/api/v1/admin/auctions').expect(403);

      await grant(admin.agent, staff.user.id, 'auctions.read').expect(201);
      await staff.agent.get('/api/v1/admin/auctions').expect(200);

      // Deny one inherited permission for this person only.
      await grant(admin.agent, staff.user.id, 'payments.read', 'DENY').expect(201);
      await staff.agent.get('/api/v1/admin/payments').expect(403);
      const detail = await admin.agent.get(`/api/v1/admin/staff/${staff.user.id}`).expect(200);
      expect(detail.body.deniedPermissions).toEqual([{ key: 'payments.read', overrides: ['Department: Finance & Payment Verification'] }]);
      expect(detail.body.effectivePermissions.find((p: any) => p.key === 'auctions.read').sources).toEqual(['Individual grant']);

      // Colleagues in the same department are unaffected.
      const colleague = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
      await colleague.agent.get('/api/v1/admin/payments').expect(200);

      // Lifting the denial restores the inherited permission.
      await admin.agent.delete(`/api/v1/admin/staff/${staff.user.id}/permissions/payments.read`).expect(200);
      await staff.agent.get('/api/v1/admin/payments').expect(200);
      const log = await t.prisma.auditLog.findMany({ where: { entityId: staff.user.id, action: { startsWith: 'permission.' } }, orderBy: { createdAt: 'asc' } });
      expect(log.map((l) => l.action)).toEqual(['permission.granted', 'permission.denied', 'permission.denial_lifted']);
    });

    it('supports staff with no department and only the permissions given to them', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const staff = await createStaff(t);
      for (const p of ['refunds.read', 'refunds.approve']) await grant(admin.agent, staff.user.id, p).expect(201);
      await staff.agent.get('/api/v1/admin/refunds').expect(200);
      await staff.agent.get('/api/v1/admin/payments').expect(403); // no other finance permission came with it
      const me = await staff.agent.get('/api/v1/admin/me').expect(200);
      expect(me.body.permissions).toEqual(['admin.access', 'refunds.approve', 'refunds.read']);
      expect(me.body.departments).toEqual([]);
    });

    it('moves staff between departments without losing their individual grants', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const staff = await createStaff(t, { departments: [{ key: 'AUCTIONS' }], permissions: ['reports.read'] });
      const finance = await dept('FINANCE');
      await staff.agent.get('/api/v1/admin/auctions').expect(200);

      await admin.agent.put(`/api/v1/admin/staff/${staff.user.id}/departments`).send({ departments: [{ departmentId: finance.id, position: 'MEMBER' }] }).expect(200);
      await staff.agent.get('/api/v1/admin/auctions').expect(403);
      await staff.agent.get('/api/v1/admin/payments').expect(200);
      await staff.agent.get('/api/v1/admin/reports/summary').expect(200);

      const entry = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'staff.departments_set', entityId: staff.user.id } });
      expect(entry.before).toEqual([{ department: 'AUCTIONS', position: 'MEMBER' }]);
      expect(entry.after).toEqual([{ department: 'FINANCE', position: 'MEMBER' }]);
      expect(await t.prisma.userPermission.count({ where: { userId: staff.user.id } })).toBe(1);
    });

    it('lets finance staff manage auctions and auction staff verify payments', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const financeStaff = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
      const auctionStaff = await createStaff(t, { departments: [{ key: 'AUCTIONS' }] });
      for (const p of ['auctions.read', 'auctions.create']) await grant(admin.agent, financeStaff.user.id, p).expect(201);
      for (const p of ['payments.read', 'payments.verify', 'payments.approve', 'payments.reject']) await grant(admin.agent, auctionStaff.user.id, p).expect(201);
      await financeStaff.agent.post('/api/v1/admin/auctions').send(auctionPayload()).expect(201);
      await auctionStaff.agent.get('/api/v1/admin/payments').expect(200);
    });
  });

  describe('departments are organisational groups', () => {
    it('lets admins create, fill, change and delete departments with permissions from any area', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const staff = await createStaff(t, { permissions: ['reports.read'] });
      const created = await admin.agent.post('/api/v1/admin/departments').send({ key: 'OPERATIONS', name: 'Operations', description: 'Mixed operational team' }).expect(201);
      const id = created.body.id;
      await admin.agent.put(`/api/v1/admin/departments/${id}/permissions`).send({ permissions: ['auctions.read', 'payments.read', 'refunds.read', 'disputes.read'] }).expect(200);
      await admin.agent.post(`/api/v1/admin/departments/${id}/members`).send({ userId: staff.user.id, position: 'MEMBER' }).expect(201);
      await staff.agent.get('/api/v1/admin/auctions').expect(200);
      await staff.agent.get('/api/v1/admin/refunds').expect(200);

      await admin.agent.patch(`/api/v1/admin/departments/${id}`).send({ name: 'Operations Desk' }).expect(200);
      await admin.agent.delete(`/api/v1/admin/departments/${id}`).expect(200);
      await staff.agent.get('/api/v1/admin/auctions').expect(403);
      await staff.agent.get('/api/v1/admin/reports/summary').expect(200); // individual grant survives
      expect(await t.prisma.auditLog.count({ where: { action: 'department.deleted', entityId: id } })).toBe(1);
    });

    it('keeps a deleted starting department deleted when the catalogue is re-seeded', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const reports = await dept('REPORTS');
      await admin.agent.delete(`/api/v1/admin/departments/${reports.id}`).expect(200);
      await seedRbac(t.prisma);
      expect(await t.prisma.department.findUnique({ where: { key: 'REPORTS' } })).toBeNull();
    });

    it('refuses to delete a department that still has open tasks', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const support = await dept('SUPPORT');
      await admin.agent.post('/api/v1/admin/tasks').send({ title: 'Call back customer', description: 'About the dispute', departmentId: support.id }).expect(201);
      const res = await admin.agent.delete(`/api/v1/admin/departments/${support.id}`).expect(400);
      expect(res.body.code).toBe('DEPARTMENT_HAS_OPEN_TASKS');
    });
  });

  describe('task assignment across departments', () => {
    it('assigns, reassigns and tracks tasks for anyone, with a full history', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const finance = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
      const loner = await createStaff(t); // no department at all
      const support = await dept('SUPPORT');

      // To a department the admin is not in, and to a person in another department.
      const deptTask = await admin.agent.post('/api/v1/admin/tasks').send({ title: 'Review open disputes', description: 'Weekly sweep', departmentId: support.id, priority: 'HIGH' }).expect(201);
      expect(deptTask.body.department.key).toBe('SUPPORT');
      const due = new Date(Date.now() + 86_400_000).toISOString();
      const task = await admin.agent.post('/api/v1/admin/tasks').send({ title: 'Check statement', description: 'Match yesterday’s transfers', assigneeId: finance.user.id, dueAt: due }).expect(201);
      expect(task.body.department).toBeNull();

      // Reassign to someone with no department, and change the deadline and priority.
      await admin.agent.patch(`/api/v1/admin/tasks/${task.body.id}`).send({ assigneeId: loner.user.id, priority: 'URGENT', departmentId: support.id }).expect(200);
      await finance.agent.get(`/api/v1/admin/tasks/${task.body.id}`).expect(404);
      await loner.agent.patch(`/api/v1/admin/tasks/${task.body.id}`).send({ status: 'IN_PROGRESS', note: 'Started' }).expect(200);
      await loner.agent.patch(`/api/v1/admin/tasks/${task.body.id}`).send({ status: 'DONE' }).expect(200);
      await loner.agent.patch(`/api/v1/admin/tasks/${task.body.id}`).send({ assigneeId: finance.user.id }).expect(403); // assignees cannot reassign

      const detail = await admin.agent.get(`/api/v1/admin/tasks/${task.body.id}`).expect(200);
      expect(detail.body.status).toBe('DONE');
      expect(detail.body.events.map((e: any) => e.type)).toEqual(['CREATED', 'ASSIGNED', 'PRIORITY_CHANGED', 'DEPARTMENT_ASSIGNED', 'REASSIGNED', 'STATUS_CHANGED', 'COMMENT', 'STATUS_CHANGED']);
      const all = await admin.agent.get('/api/v1/admin/tasks?scope=all').expect(200);
      expect(all.body.total).toBe(2);
    });

    it('never grants permissions through a task, and refuses assignees who lack the required one', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const staff = await createStaff(t, { departments: [{ key: 'SUPPORT' }] });
      const res = await admin.agent.post('/api/v1/admin/tasks').send({ title: 'Verify payment', description: 'Check the transfer', assigneeId: staff.user.id, requiredPermission: 'payments.verify' }).expect(403);
      expect(res.body.code).toBe('ASSIGNEE_LACKS_PERMISSION');

      const ok = await admin.agent.post('/api/v1/admin/tasks').send({ title: 'Look into payment', description: 'Find the transfer', assigneeId: staff.user.id }).expect(201);
      await staff.agent.get(`/api/v1/admin/tasks/${ok.body.id}`).expect(200);
      await staff.agent.get('/api/v1/admin/payments').expect(403);
      // Changing the requirement re-checks the current assignee.
      await admin.agent.patch(`/api/v1/admin/tasks/${ok.body.id}`).send({ requiredPermission: 'payments.verify' }).expect(403);
      await grant(admin.agent, staff.user.id, 'payments.verify').expect(201);
      await admin.agent.patch(`/api/v1/admin/tasks/${ok.body.id}`).send({ requiredPermission: 'payments.verify' }).expect(200);
    });

    it('shows a department’s tasks to its members only, and everything to task readers', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const member = await createStaff(t, { departments: [{ key: 'SUPPORT' }] });
      const outsider = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
      const reader = await createStaff(t, { permissions: ['tasks.read'] });
      const support = await dept('SUPPORT');
      const task = await admin.agent.post('/api/v1/admin/tasks').send({ title: 'Team task', description: 'For support', departmentId: support.id }).expect(201);
      await member.agent.get(`/api/v1/admin/tasks/${task.body.id}`).expect(200);
      await outsider.agent.get(`/api/v1/admin/tasks/${task.body.id}`).expect(404);
      await reader.agent.get(`/api/v1/admin/tasks/${task.body.id}`).expect(200);
      await reader.agent.post('/api/v1/admin/tasks').send({ title: 'Nope', description: 'Reading is not managing', departmentId: support.id }).expect(403);
    });
  });

  describe('privilege escalation prevention', () => {
    it('keeps admins within their delegation ceiling', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const staff = await createStaff(t);
      for (const p of ['audit.read', 'permissions.manage', 'staff.manage', 'settings.manage']) {
        const res = await grant(admin.agent, staff.user.id, p).expect(403);
        expect(res.body.code).toBe('BEYOND_AUTHORITY');
      }
      const role = await grant(admin.agent, staff.user.id, 'roles.manage').expect(403);
      expect(role.body.code).toBe('SYSTEM_PERMISSION');
      const reports = await dept('REPORTS');
      const bundle = await admin.agent.put(`/api/v1/admin/departments/${reports.id}/permissions`).send({ permissions: ['reports.read', 'audit.read'] }).expect(403);
      expect(bundle.body.code).toBe('BEYOND_AUTHORITY');
    });

    it('does not let an admin hand out a super-admin-only bundle through department membership', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const admin = await createStaff(t, { role: 'ADMIN' });
      const staff = await createStaff(t);
      const reports = await dept('REPORTS');
      await sa.agent.put(`/api/v1/admin/departments/${reports.id}/permissions`).send({ permissions: ['reports.read', 'audit.read'] }).expect(200);
      const res = await admin.agent.post(`/api/v1/admin/departments/${reports.id}/members`).send({ userId: staff.user.id, position: 'MEMBER' }).expect(403);
      expect(res.body.code).toBe('BEYOND_AUTHORITY');
      // The admin may still change what is within their authority, leaving the super admin's addition in place.
      await admin.agent.put(`/api/v1/admin/departments/${reports.id}/permissions`).send({ permissions: ['reports.read', 'audit.read', 'payments.read'] }).expect(200);
    });

    it('stops admins from changing the access of other admins or super admins', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const peer = await createStaff(t, { role: 'ADMIN' });
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const finance = await dept('FINANCE');
      for (const res of [
        await grant(admin.agent, peer.user.id, 'payments.verify'),
        await grant(admin.agent, peer.user.id, 'auctions.read', 'DENY'),
        await grant(admin.agent, sa.user.id, 'payments.read'),
        await admin.agent.patch(`/api/v1/admin/staff/${peer.user.id}/status`).send({ status: 'SUSPENDED', reason: 'peer takeover attempt' }),
        await admin.agent.put(`/api/v1/admin/staff/${peer.user.id}/departments`).send({ departments: [{ departmentId: finance.id, position: 'MEMBER' }] }),
      ]) {
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('TARGET_OUTRANKS_YOU');
      }
      // Nor change a department a peer belongs to.
      await sa.agent.post(`/api/v1/admin/departments/${finance.id}/members`).send({ userId: peer.user.id, position: 'MEMBER' }).expect(201);
      const res = await admin.agent.put(`/api/v1/admin/departments/${finance.id}/permissions`).send({ permissions: ['payments.read'] }).expect(403);
      expect(res.body.code).toBe('TARGET_OUTRANKS_YOU');
    });

    it('gives staff no way to escalate, even holding permissions.manage', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const staff = await createStaff(t, { permissions: ['staff.read'] });
      const other = await createStaff(t);
      await grant(sa.agent, staff.user.id, 'permissions.manage').expect(201);
      const self = await grant(staff.agent, staff.user.id, 'payments.verify').expect(403);
      expect(self.body.code).toBe('SELF_ACTION_FORBIDDEN');
      const peer = await grant(staff.agent, other.user.id, 'payments.read').expect(403);
      expect(peer.body.code).toBe('BEYOND_AUTHORITY');
      const own = await staff.agent.put(`/api/v1/admin/staff/${staff.user.id}/departments`).send({ departments: [] }).expect(403);
      expect(own.body.code).toBe('FORBIDDEN'); // no departments.manage at all
    });

    it('lets only super admins appoint admins, and still forbids self-service', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const target = await createStaff(t);
      await sa.agent.post(`/api/v1/admin/staff/${target.user.id}/roles`).send({ roleId: (await role('ADMIN')).id }).expect(201);
      const me = await target.agent.get('/api/v1/admin/me').expect(200);
      expect(me.body.level).toBe('ADMIN');
      const res = await sa.agent.put(`/api/v1/admin/staff/${sa.user.id}/departments`).send({ departments: [] }).expect(403);
      expect(res.body.code).toBe('SELF_ACTION_FORBIDDEN');
    });
  });

  describe('financial separation of duties', () => {
    it('refuses conflicting combinations from any source, and an individual denial can resolve them (strict mode)', async () => {
      await strictMode(t.prisma);
      const admin = await createStaff(t, { role: 'ADMIN' });
      const approver = await createStaff(t, { permissions: ['refunds.approve'] });
      const finance = await dept('FINANCE');
      const blocked = await admin.agent.put(`/api/v1/admin/staff/${approver.user.id}/departments`).send({ departments: [{ departmentId: finance.id, position: 'MEMBER' }] }).expect(403);
      expect(blocked.body.code).toBe('SOD_CONFLICT');
      expect((await grant(admin.agent, approver.user.id, 'payments.approve').expect(403)).body.code).toBe('SOD_CONFLICT');

      // Remove the conflicting parts of the Finance bundle for this person only, then they may join.
      for (const p of ['payments.verify', 'payments.approve', 'refunds.process']) await grant(admin.agent, approver.user.id, p, 'DENY').expect(201);
      await admin.agent.put(`/api/v1/admin/staff/${approver.user.id}/departments`).send({ departments: [{ departmentId: finance.id, position: 'MEMBER' }] }).expect(200);
      // Lifting a denial that would create a conflict is refused, too.
      expect((await admin.agent.delete(`/api/v1/admin/staff/${approver.user.id}/permissions/payments.verify`).expect(403)).body.code).toBe('SOD_CONFLICT');
    });

    it('splits payment approval and rejection from verification', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const manager = await createStaff(t, { departments: [{ key: 'AUCTIONS' }] });
      const verifier = await createStaff(t, { permissions: ['payments.read', 'payments.verify'] });
      const created = await manager.agent.post('/api/v1/admin/auctions').send(auctionPayload()).expect(201);
      await manager.agent.post(`/api/v1/admin/auctions/${created.body.id}/images`).attach('images', PNG, 'photo.png').expect(201);
      await manager.agent.post(`/api/v1/admin/auctions/${created.body.id}/publish`).expect(200);
      const c = await registerAndSignIn(t);
      const reg = await c.agent.post(`/api/v1/auctions/${created.body.id}/register`).expect(201);
      const pay = await c.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id, reference: telebirrRef(), senderPhone: c.payload.phone, amount: 250, transactionDate: new Date().toISOString() }).expect(201);

      await verifier.agent.post(`/api/v1/admin/payments/${pay.body.id}/claim`).expect(200);
      const decision = { referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Seen in statement' };
      await verifier.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send(decision).expect(403);
      await verifier.agent.post(`/api/v1/admin/payments/${pay.body.id}/reject`).send({ note: 'Not in the statement' }).expect(403);
      await grant(sa.agent, verifier.user.id, 'payments.approve').expect(201);
      await verifier.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send(decision).expect(200);
    });

    it('keeps hands-on money permissions out of every system role', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const admin = await createStaff(t, { role: 'ADMIN' });
      for (const agent of [sa.agent, admin.agent]) {
        const me = await agent.get('/api/v1/admin/me').expect(200);
        for (const p of ['payments.verify', 'payments.approve', 'refunds.approve', 'refunds.process', 'refunds.verify_transfer']) expect(me.body.permissions).not.toContain(p);
      }
    });
  });
});
