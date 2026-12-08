import { createHmac } from 'crypto';
import { ChapaClient, ChapaVerification } from '../src/payments/chapa.client';
import { ChapaPaymentsService } from '../src/payments/chapa-payments.service';
import { auctionPayload, createStaff, createTestApp, PNG, registerAndSignIn, resetDb, telebirrRef, TestApp } from './helpers';

const WEBHOOK_SECRET = 'whsec-e2e-secret';
const KEYS = ['CHAPA_SECRET_KEY', 'CHAPA_WEBHOOK_SECRET'] as const;

/**
 * Online payments through Chapa, end to end against the real app and database. Only Chapa's own
 * HTTP API is replaced: `initialize` returns a fake checkout page and `verify` says what we tell it.
 */
describe('Chapa online payments (e2e)', () => {
  let t: TestApp;
  let chapa: ChapaClient;
  let verifyResult: (txRef: string) => ChapaVerification;
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    for (const k of KEYS) saved[k] = process.env[k];
    process.env.CHAPA_SECRET_KEY = 'CHAPA_TEST_PRIV_e2eFakeKey0123456789';
    process.env.CHAPA_WEBHOOK_SECRET = WEBHOOK_SECRET;
    t = await createTestApp();
    chapa = t.app.get(ChapaClient);
    jest.spyOn(chapa, 'initialize').mockImplementation(async (i) => ({ checkoutUrl: `https://checkout.chapa.test/${i.txRef}` }));
    jest.spyOn(chapa, 'verify').mockImplementation(async (txRef) => verifyResult(txRef));
  });
  afterAll(async () => {
    await t.close();
    for (const k of KEYS) (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]));
  });
  beforeEach(async () => {
    await resetDb(t.prisma);
    verifyResult = () => ({ status: 'missing' });
    (chapa.verify as jest.Mock).mockClear();
  });

  const paid = (amount = '250'): ChapaVerification => ({ status: 'success', amount, currency: 'ETB', reference: 'APchapa123', method: 'telebirr' });

  async function publishedAuction() {
    const manager = await createStaff(t, { departments: [{ key: 'AUCTIONS' }] });
    const created = await manager.agent.post('/api/v1/admin/auctions').send(auctionPayload()).expect(201);
    await manager.agent.post(`/api/v1/admin/auctions/${created.body.id}/images`).attach('images', PNG, 'photo.png').expect(201);
    await manager.agent.post(`/api/v1/admin/auctions/${created.body.id}/publish`).expect(200);
    return created.body.id as string;
  }

  async function startedCheckout() {
    const auctionId = await publishedAuction();
    const c = await registerAndSignIn(t);
    const reg = await c.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
    const start = await c.agent.post('/api/v1/me/payments/chapa').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id }).expect(201);
    return { ...c, auctionId, registrationId: reg.body.id as string, txRef: start.body.txRef as string, start };
  }

  function webhook(body: object, secret = WEBHOOK_SECRET) {
    const raw = JSON.stringify(body);
    const sig = createHmac('sha256', secret).update(raw).digest('hex');
    return t.agent().post('/api/v1/webhooks/chapa').set('Content-Type', 'application/json').set('x-chapa-signature', sig).send(raw);
  }

  it('says whether online payment is on', async () => {
    const r = await t.agent().get('/api/v1/payments/methods').expect(200);
    expect(r.body).toEqual({ chapa: true, chapaTestMode: true });
  });

  it('starts a checkout, and a signed webhook confirmed by Chapa approves the bidder', async () => {
    const c = await startedCheckout();
    expect(c.txRef).toMatch(/^MEL[A-F0-9]{17}$/);
    expect(c.start.body.checkoutUrl).toBe(`https://checkout.chapa.test/${c.txRef}`);
    const init = (chapa.initialize as jest.Mock).mock.calls.at(-1)[0];
    expect(init).toMatchObject({ amount: '250.00', email: c.payload.email, phone: `+251${c.payload.phone.slice(1)}` });
    expect(init.returnUrl).toContain(`/dashboard/payments/return?tx_ref=${c.txRef}`);

    let p = await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } });
    expect(p).toMatchObject({ provider: 'CHAPA', status: 'AWAITING_PAYMENT' });
    // An unpaid checkout does not block the registration from paying.
    expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: c.registrationId } })).status).toBe('PENDING_PAYMENT');

    verifyResult = () => paid();
    await webhook({ event: 'charge.success', merchant_reference: c.txRef, status: 'success' }).expect(200);

    p = await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } });
    expect(p).toMatchObject({ status: 'APPROVED', providerRef: 'APchapa123', paymentMethod: 'telebirr', riskFlags: [], decidedById: null });
    expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: c.registrationId } })).status).toBe('APPROVED');
    const notes = await t.prisma.notification.findMany({ where: { userId: c.user.id, type: 'PAYMENT' } });
    expect(notes.map((n) => n.messageKey)).toContain('payment.chapaVerifiedBid');
    expect(await t.prisma.auditLog.count({ where: { action: 'payment.approved', entityId: p.id, actorId: null } })).toBe(1);

    // Chapa retries and the return page arrives later: nothing changes and Chapa is not asked again.
    (chapa.verify as jest.Mock).mockClear();
    await webhook({ event: 'charge.success', merchant_reference: c.txRef, status: 'success' }).expect(200);
    const check = await c.agent.post('/api/v1/me/payments/chapa/check').send({ txRef: c.txRef }).expect(200);
    expect(check.body.status).toBe('APPROVED');
    expect(chapa.verify).not.toHaveBeenCalled();
    expect(await t.prisma.paymentEvent.count({ where: { paymentId: p.id, type: 'CHAPA_CONFIRMED' } })).toBe(1);
  });

  it('refuses a webhook with a bad signature without asking Chapa', async () => {
    const c = await startedCheckout();
    verifyResult = () => paid();
    await webhook({ merchant_reference: c.txRef }, 'wrong-secret').expect(401);
    await t.agent().post('/api/v1/webhooks/chapa').send({ merchant_reference: c.txRef }).expect(401);
    expect(chapa.verify).not.toHaveBeenCalled();
    expect((await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } })).status).toBe('AWAITING_PAYMENT');
  });

  it('never trusts the webhook body: only what Chapa’s verify API says counts', async () => {
    const c = await startedCheckout();
    verifyResult = () => ({ status: 'pending' });
    await webhook({ event: 'charge.success', merchant_reference: c.txRef, status: 'success', amount: '250' }).expect(200);
    expect((await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } })).status).toBe('AWAITING_PAYMENT');
  });

  it('confirms from the return page and from Chapa’s callback too', async () => {
    const a = await startedCheckout();
    verifyResult = () => paid();
    const r = await a.agent.post('/api/v1/me/payments/chapa/check').send({ txRef: a.txRef }).expect(200);
    expect(r.body).toMatchObject({ status: 'APPROVED', paymentMethod: 'telebirr', auction: { id: a.auctionId } });

    const b = await startedCheckout();
    await t.agent().get(`/api/v1/payments/chapa/callback?merchant_reference=${b.txRef}&status=success`).expect(200);
    expect((await t.prisma.payment.findFirstOrThrow({ where: { reference: b.txRef } })).status).toBe('APPROVED');
  });

  it('only lets a customer check their own payment', async () => {
    const c = await startedCheckout();
    const other = await registerAndSignIn(t);
    await other.agent.post('/api/v1/me/payments/chapa/check').send({ txRef: c.txRef }).expect(404);
  });

  it('continues the same checkout when Pay is pressed twice', async () => {
    const c = await startedCheckout();
    const again = await c.agent.post('/api/v1/me/payments/chapa').send({ category: 'REGISTRATION_FEE', registrationId: c.registrationId }).expect(201);
    expect(again.body.txRef).toBe(c.txRef);
    expect(await t.prisma.payment.count({ where: { registrationId: c.registrationId } })).toBe(1);
  });

  it('approves when the customer also paid Chapa’s fee on top', async () => {
    const c = await startedCheckout();
    verifyResult = () => ({ ...paid('256.25'), fee: '6.25' });
    await webhook({ merchant_reference: c.txRef }).expect(200);
    const p = await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } });
    expect(p.status).toBe('APPROVED');
    expect(p.submittedAmount.toString()).toBe('250');
    const ev = await t.prisma.paymentEvent.findFirstOrThrow({ where: { paymentId: p.id, type: 'CHAPA_CONFIRMED' } });
    expect(ev.metadata).toMatchObject({ paidByCustomer: '256.25', chapaFee: '6.25' });
  });

  it('holds a payment of the wrong amount for a person to check', async () => {
    const c = await startedCheckout();
    verifyResult = () => paid('200');
    await webhook({ merchant_reference: c.txRef }).expect(200);
    const p = await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } });
    expect(p.status).toBe('PENDING_VERIFICATION');
    expect(p.riskFlags).toEqual(['AMOUNT_MISMATCH']);
    expect(p.submittedAmount.toString()).toBe('200');
    expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: c.registrationId } })).status).toBe('PENDING_PAYMENT');

    // It is now an ordinary item in the finance queue.
    const verifier = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
    const list = await verifier.agent.get('/api/v1/admin/payments?provider=CHAPA').expect(200);
    expect(list.body.items.map((x: { id: string }) => x.id)).toEqual([p.id]);
    await verifier.agent.post(`/api/v1/admin/payments/${p.id}/claim`).expect(200);
  });

  it('holds an online payment that duplicates a manual one', async () => {
    const c = await startedCheckout();
    await c.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: c.registrationId, reference: telebirrRef(), senderPhone: c.payload.phone, amount: 250, transactionDate: new Date().toISOString() }).expect(201);
    verifyResult = () => paid();
    await webhook({ merchant_reference: c.txRef }).expect(200);
    const p = await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } });
    expect(p.status).toBe('PENDING_VERIFICATION');
    expect(p.riskFlags).toContain('DUPLICATE_PAYMENT');
  });

  it('gives up an unpaid checkout after the time limit, so the customer can start again', async () => {
    const c = await startedCheckout();
    const sweeper = t.app.get(ChapaPaymentsService);
    await sweeper.sweep();
    expect((await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } })).status).toBe('AWAITING_PAYMENT');

    await t.prisma.payment.updateMany({ where: { reference: c.txRef }, data: { createdAt: new Date(Date.now() - 2 * 3_600_000) } });
    await sweeper.sweep();
    expect((await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } })).status).toBe('EXPIRED');

    const again = await c.agent.post('/api/v1/me/payments/chapa').send({ category: 'REGISTRATION_FEE', registrationId: c.registrationId }).expect(201);
    expect(again.body.txRef).not.toBe(c.txRef);

    // A late payment on the abandoned link still counts once Chapa confirms it.
    verifyResult = (ref) => (ref === c.txRef ? paid() : { status: 'missing' });
    await webhook({ merchant_reference: c.txRef }).expect(200);
    expect((await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } })).status).toBe('APPROVED');
    expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: c.registrationId } })).status).toBe('APPROVED');
  });

  it('closes the attempt when Chapa refuses to start a checkout', async () => {
    const auctionId = await publishedAuction();
    const c = await registerAndSignIn(t);
    const reg = await c.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
    const { ChapaError } = await import('../src/payments/chapa.client');
    (chapa.initialize as jest.Mock).mockRejectedValueOnce(new ChapaError('down'));
    const r = await c.agent.post('/api/v1/me/payments/chapa').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id }).expect(503);
    expect(r.body.code).toBe('PAYMENT_PROVIDER_UNAVAILABLE');
    expect((await t.prisma.payment.findFirstOrThrow({ where: { registrationId: reg.body.id } })).status).toBe('EXPIRED');
  });
});
