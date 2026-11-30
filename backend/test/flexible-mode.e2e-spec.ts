import { auctionPayload, createStaff, createTestApp, PNG, registerAndSignIn, resetDb, strictMode, telebirrRef, TestApp } from './helpers';

type Agent = ReturnType<TestApp['agent']>;

/**
 * Flexible mode (the default): one person may hold any mix of permissions and carry a payment, refund
 * or approval through every step. Linked permissions travel together. A super admin can switch strict
 * separation of duties back on.
 */
describe('Flexible mode (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  const dept = (key: string) => t.prisma.department.findUniqueOrThrow({ where: { key } });
  const grant = (agent: Agent, userId: string, permission: string, effect: 'ALLOW' | 'DENY' = 'ALLOW') =>
    agent.post(`/api/v1/admin/staff/${userId}/permissions`).send({ permission, effect, reason: `test ${effect.toLowerCase()} ${permission}` });
  const decision = { referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Seen in statement' };

  /** A published auction, and a customer who paid its fee (not yet verified). */
  async function paidRegistration(overrides: Record<string, unknown> = {}) {
    const manager = await createStaff(t, { departments: [{ key: 'AUCTIONS' }] });
    const created = await manager.agent.post('/api/v1/admin/auctions').send(auctionPayload(overrides)).expect(201);
    await manager.agent.post(`/api/v1/admin/auctions/${created.body.id}/images`).attach('images', PNG, 'photo.png').expect(201);
    await manager.agent.post(`/api/v1/admin/auctions/${created.body.id}/publish`).expect(200);
    const c = await registerAndSignIn(t);
    const reg = await c.agent.post(`/api/v1/auctions/${created.body.id}/register`).expect(201);
    const reference = telebirrRef();
    const pay = await c.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id, reference, senderPhone: c.payload.phone, amount: 250, transactionDate: new Date().toISOString() }).expect(201);
    return { customer: c, registrationId: reg.body.id as string, paymentId: pay.body.id as string, reference };
  }

  describe('one person can do everything they were given', () => {
    it('allows any combination of permissions, from any source', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const staff = await createStaff(t, { permissions: ['refunds.approve'] });
      const finance = await dept('FINANCE');
      await admin.agent.put(`/api/v1/admin/staff/${staff.user.id}/departments`).send({ departments: [{ departmentId: finance.id, position: 'MEMBER' }] }).expect(200);
      const me = await staff.agent.get('/api/v1/admin/me').expect(200);
      for (const p of ['refunds.approve', 'refunds.process', 'payments.verify', 'payments.approve']) expect(me.body.permissions).toContain(p);
    });

    it('lets one person verify a payment and take its refund through every step', async () => {
      const { customer, paymentId, reference } = await paidRegistration();
      const allInOne = await createStaff(t, { departments: [{ key: 'FINANCE' }, { key: 'REFUNDS' }], permissions: ['refunds.approve'] });
      await allInOne.agent.post(`/api/v1/admin/payments/${paymentId}/claim`).expect(200);
      await allInOne.agent.post(`/api/v1/admin/payments/${paymentId}/approve`).send(decision).expect(200);

      const req = await customer.agent.post('/api/v1/me/refunds').send({ paymentId, originalReference: reference, customerPhone: customer.payload.phone, destinationPhone: customer.payload.phone, reason: 'I can no longer attend' }).expect(201);
      const id = req.body.id;
      await allInOne.agent.post(`/api/v1/admin/refunds/${id}/start-review`).expect(200);
      await allInOne.agent.post(`/api/v1/admin/refunds/${id}/review`).send({ recommendation: 'APPROVE', recommendedAmount: 250, note: 'Before bidding opened' }).expect(200);
      await allInOne.agent.post(`/api/v1/admin/refunds/${id}/approve`).send({ approvedAmount: 250, note: 'Approved' }).expect(200);
      await allInOne.agent.post(`/api/v1/admin/refunds/${id}/start-processing`).expect(200);
      await allInOne.agent.post(`/api/v1/admin/refunds/${id}/record-transfer`).send({ transferReference: telebirrRef(), destinationPhone: req.body.destinationPhone, transferredAt: new Date().toISOString() }).expect(200);
      await allInOne.agent.post(`/api/v1/admin/refunds/${id}/complete`).send({ transferConfirmed: true, note: 'Seen in statement' }).expect(200);
      const r = await t.prisma.refund.findUniqueOrThrow({ where: { id } });
      expect(r.status).toBe('COMPLETED');
      expect(new Set([r.reviewerId, r.approverId, r.processorId, r.completedById])).toEqual(new Set([allInOne.user.id]));
    });

    it('lets the verifier also approve eligibility on a manual-review lot', async () => {
      const { registrationId, paymentId } = await paidRegistration({ requireEligibilityReview: true });
      const staff = await createStaff(t, { departments: [{ key: 'FINANCE' }, { key: 'REGISTRATION' }] });
      await staff.agent.post(`/api/v1/admin/payments/${paymentId}/claim`).expect(200);
      await staff.agent.post(`/api/v1/admin/payments/${paymentId}/approve`).send(decision).expect(200);
      expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: registrationId } })).status).toBe('PAYMENT_VERIFIED');
      await staff.agent.post(`/api/v1/admin/registrations/${registrationId}/approve`).send({ note: 'Checked' }).expect(200);
      expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: registrationId } })).status).toBe('APPROVED');
    });

    it('lets the requester approve their own request, and re-verify a reopened payment', async () => {
      const { paymentId } = await paidRegistration();
      const staff = await createStaff(t, { departments: [{ key: 'FINANCE' }], permissions: ['approvals.finance'] });
      await staff.agent.post(`/api/v1/admin/payments/${paymentId}/claim`).expect(200);
      await staff.agent.post(`/api/v1/admin/payments/${paymentId}/approve`).send(decision).expect(200);
      const approval = await staff.agent.post(`/api/v1/admin/payments/${paymentId}/reopen-request`).send({ reason: 'Reference not found on re-check' }).expect(200);
      const list = await staff.agent.get('/api/v1/admin/approvals?status=PENDING').expect(200);
      expect(list.body.items[0].canDecide).toBe(true);
      await staff.agent.post(`/api/v1/admin/approvals/${approval.body.id}/approve`).send({ note: 'Re-check' }).expect(200);
      expect((await t.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('PENDING_VERIFICATION');
      await staff.agent.post(`/api/v1/admin/payments/${paymentId}/claim`).expect(200);
      await staff.agent.post(`/api/v1/admin/payments/${paymentId}/approve`).send(decision).expect(200);
    });

    it('still lets nobody act without being granted the permission', async () => {
      const staff = await createStaff(t);
      for (const path of ['/api/v1/admin/payments', '/api/v1/admin/refunds', '/api/v1/admin/auctions', '/api/v1/admin/approvals']) {
        const res = await staff.agent.get(path);
        if (path.endsWith('approvals')) expect(res.body.items ?? []).toEqual([]);
        else expect(res.status).toBe(403);
      }
    });
  });

  describe('linked permissions travel together', () => {
    it('adds what a permission needs when it is granted, and removes dependents with it', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const staff = await createStaff(t);
      const res = await grant(admin.agent, staff.user.id, 'payments.approve').expect(201);
      expect(res.body.alsoGranted.sort()).toEqual(['payments.read', 'payments.verify']);
      let me = await staff.agent.get('/api/v1/admin/me').expect(200);
      expect(me.body.permissions).toEqual(['admin.access', 'payments.approve', 'payments.read', 'payments.verify']);

      const revoked = await admin.agent.delete(`/api/v1/admin/staff/${staff.user.id}/permissions/payments.verify`).expect(200);
      expect(revoked.body.alsoRevoked).toEqual(['payments.approve']);
      me = await staff.agent.get('/api/v1/admin/me').expect(200);
      expect(me.body.permissions).toEqual(['admin.access', 'payments.read']);
      const log = await t.prisma.auditLog.findFirstOrThrow({ where: { action: 'permission.granted', entityId: staff.user.id } });
      expect((log.after as any).alsoGranted.sort()).toEqual(['payments.read', 'payments.verify']);
    });

    it('denying a permission also stops everything that depends on it', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const staff = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
      await grant(admin.agent, staff.user.id, 'payments.read', 'DENY').expect(201);
      const me = await staff.agent.get('/api/v1/admin/me').expect(200);
      for (const p of ['payments.read', 'payments.verify', 'payments.approve', 'payments.reject', 'payments.reopen']) expect(me.body.permissions).not.toContain(p);
      expect(me.body.permissions).toContain('refunds.process');
      await staff.agent.get('/api/v1/admin/payments').expect(403);
    });

    it('bundles linked permissions into departments', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const reports = await dept('REPORTS');
      const res = await admin.agent.put(`/api/v1/admin/departments/${reports.id}/permissions`).send({ permissions: ['reports.read', 'refunds.process', 'auctions.publish'] }).expect(200);
      expect(res.body.permissions).toEqual(['auctions.publish', 'auctions.read', 'refunds.process', 'refunds.read', 'reports.read']);
    });

    it('shows each permission’s links in the catalogue', async () => {
      const admin = await createStaff(t, { role: 'ADMIN' });
      const cat = await admin.agent.get('/api/v1/admin/permissions').expect(200);
      expect(cat.body.permissions.find((p: any) => p.key === 'payments.approve').requires).toEqual(['payments.verify']);
    });
  });

  describe('switching strict separation of duties', () => {
    it('is off by default and can be switched by super admins only', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const admin = await createStaff(t, { role: 'ADMIN' });
      const before = await sa.agent.get('/api/v1/admin/settings').expect(200);
      expect(before.body.separation).toEqual({ strict: false, conflicts: [] });

      await admin.agent.put('/api/v1/admin/settings/separation').send({ strict: true }).expect(403);
      await grant(sa.agent, admin.user.id, 'settings.manage').expect(201);
      const res = await admin.agent.put('/api/v1/admin/settings/separation').send({ strict: true }).expect(403);
      expect(res.body.code).toBe('SUPER_ADMIN_ONLY');
    });

    it('lists existing conflicts when switched on, then enforces every strict rule', async () => {
      const sa = await createStaff(t, { role: 'SUPER_ADMIN' });
      const admin = await createStaff(t, { role: 'ADMIN' });
      const both = await createStaff(t, { departments: [{ key: 'FINANCE' }], name: 'Holds Both' });
      await grant(admin.agent, both.user.id, 'refunds.approve').expect(201); // fine while flexible

      const on = await sa.agent.put('/api/v1/admin/settings/separation').send({ strict: true }).expect(200);
      expect(on.body.strict).toBe(true);
      expect(on.body.conflicts.map((c: any) => c.permissions)).toEqual([['refunds.approve', 'refunds.process'], ['payments.verify', 'refunds.approve'], ['payments.approve', 'refunds.approve']]);
      expect(on.body.conflicts.every((c: any) => c.fullName === 'Holds Both')).toBe(true);
      expect(await t.prisma.auditLog.count({ where: { action: 'settings.separation_changed' } })).toBe(1);

      // Nothing was taken away, but new conflicts are refused.
      await both.agent.get('/api/v1/admin/refunds').expect(200);
      const other = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
      expect((await grant(admin.agent, other.user.id, 'refunds.approve').expect(403)).body.code).toBe('SOD_CONFLICT');

      await sa.agent.put('/api/v1/admin/settings/separation').send({ strict: false }).expect(200);
      await grant(admin.agent, other.user.id, 'refunds.approve').expect(201);
    });

    it('brings back the same-person rule on a refund in strict mode', async () => {
      await strictMode(t.prisma);
      const { customer, paymentId, reference } = await paidRegistration();
      const verifier = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
      await verifier.agent.post(`/api/v1/admin/payments/${paymentId}/claim`).expect(200);
      await verifier.agent.post(`/api/v1/admin/payments/${paymentId}/approve`).send(decision).expect(200);
      const req = await customer.agent.post('/api/v1/me/refunds').send({ paymentId, originalReference: reference, customerPhone: customer.payload.phone, destinationPhone: customer.payload.phone, reason: 'Cannot attend' }).expect(201);
      const reviewer = await createStaff(t, { departments: [{ key: 'REFUNDS' }], permissions: ['refunds.approve'] });
      await reviewer.agent.post(`/api/v1/admin/refunds/${req.body.id}/start-review`).expect(200);
      await reviewer.agent.post(`/api/v1/admin/refunds/${req.body.id}/review`).send({ recommendation: 'APPROVE', recommendedAmount: 250, note: 'Full refund agreed' }).expect(200);
      expect((await reviewer.agent.post(`/api/v1/admin/refunds/${req.body.id}/approve`).send({ approvedAmount: 250, note: 'self' }).expect(403)).body.code).toBe('SOD_SAME_PERSON');
    });
  });
});
