import { createHmac } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { ChapaBusy, ChapaClient, ChapaError, ChapaRefund, ChapaRefused, ChapaVerification } from '../src/payments/chapa.client';
import { ChapaRefundQueue } from '../src/payments/chapa-refund-queue';
import { RefundsService } from '../src/payments/refunds.service';
import { ChapaPaymentsService } from '../src/payments/chapa-payments.service';
import { auctionPayload, createStaff, createTestApp, PNG, registerAndSignIn, resetDb, telebirrRef, TestApp } from './helpers';

const WEBHOOK_SECRET = 'whsec-e2e-secret';
const KEYS = ['CHAPA_SECRET_KEY', 'CHAPA_WEBHOOK_SECRET', 'CHAPA_REFUND_INTERVAL_MS'] as const;

/**
 * Online payments through Chapa, end to end against the real app and database. Only Chapa's own
 * HTTP API is replaced: `initialize` returns a fake checkout page and `verify` says what we tell it.
 */
describe('Chapa online payments (e2e)', () => {
  let t: TestApp;
  let chapa: ChapaClient;
  let verifyResult: (txRef: string) => ChapaVerification;
  let refundResult: (input: { paymentReference: string; amount: string; key: string }) => ChapaRefund | Promise<ChapaRefund>;
  let queue: ChapaRefundQueue;
  let refundCheck: (ref: string) => ChapaRefund | null;
  let refundsAtChapa: () => ChapaRefund[];
  const saved: Record<string, string | undefined> = {};

  beforeAll(async () => {
    for (const k of KEYS) saved[k] = process.env[k];
    process.env.CHAPA_SECRET_KEY = 'CHAPA_TEST_PRIV_e2eFakeKey0123456789';
    process.env.CHAPA_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.CHAPA_REFUND_INTERVAL_MS = '7';
    t = await createTestApp();
    chapa = t.app.get(ChapaClient);
    jest.spyOn(chapa, 'initialize').mockImplementation(async (i) => ({ checkoutUrl: `https://checkout.chapa.test/${i.txRef}` }));
    jest.spyOn(chapa, 'verify').mockImplementation(async (txRef) => verifyResult(txRef));
    jest.spyOn(chapa, 'refund').mockImplementation(async (i) => refundResult(i));
    queue = t.app.get(ChapaRefundQueue);
    jest.spyOn(queue, 'sleep').mockResolvedValue(undefined);
    jest.spyOn(chapa, 'verifyRefund').mockImplementation(async (ref) => refundCheck(ref));
    jest.spyOn(chapa, 'findRefunds').mockImplementation(async () => refundsAtChapa());
  });
  afterAll(async () => {
    await t.close();
    for (const k of KEYS) (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]));
  });
  beforeEach(async () => {
    await queue.drain(); // let any run the last test started finish first
    await resetDb(t.prisma);
    verifyResult = () => ({ status: 'missing' });
    (chapa.verify as jest.Mock).mockClear();
    (chapa.refund as jest.Mock).mockClear();
    (chapa.verifyRefund as jest.Mock).mockClear();
    (chapa.findRefunds as jest.Mock).mockClear();
    (queue.sleep as jest.Mock).mockClear();
    Object.assign(queue, { pausedUntil: 0 });
    refundsAtChapa = () => [];
    refundResult = () => ({ status: 'pending', reference: 'API-REF1', chapaStatus: 'PENDING' });
    refundCheck = () => ({ status: 'pending', reference: 'API-REF1', chapaStatus: 'PENDING' });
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

  it('tells the customer why a payment did not go through', async () => {
    const declined = await startedCheckout();
    verifyResult = () => ({ status: 'failed', chapaStatus: 'FAILED', reason: 'INSUFFICIENT_FUNDS', reference: 'CH1' });
    const r1 = await declined.agent.post('/api/v1/me/payments/chapa/check').send({ txRef: declined.txRef }).expect(200);
    expect(r1.body).toMatchObject({ status: 'EXPIRED', failure: { kind: 'FAILED', reason: 'INSUFFICIENT_FUNDS' } });
    // Asking again gives the same answer, from what was recorded.
    const again = await declined.agent.post('/api/v1/me/payments/chapa/check').send({ txRef: declined.txRef }).expect(200);
    expect(again.body.failure).toEqual({ kind: 'FAILED', reason: 'INSUFFICIENT_FUNDS' });

    const cancelled = await startedCheckout();
    verifyResult = () => ({ status: 'failed', chapaStatus: 'CANCELLED', reference: 'CH2' });
    const r2 = await cancelled.agent.post('/api/v1/me/payments/chapa/check').send({ txRef: cancelled.txRef }).expect(200);
    expect(r2.body.failure).toEqual({ kind: 'CANCELLED', reason: null });

    const abandoned = await startedCheckout();
    await t.prisma.payment.updateMany({ where: { reference: abandoned.txRef }, data: { createdAt: new Date(Date.now() - 2 * 3_600_000) } });
    verifyResult = () => ({ status: 'missing' });
    const r3 = await abandoned.agent.post('/api/v1/me/payments/chapa/check').send({ txRef: abandoned.txRef }).expect(200);
    expect(r3.body).toMatchObject({ status: 'EXPIRED', failure: { kind: 'EXPIRED', reason: null } });

    // A paid or open payment has no failure.
    const ok = await startedCheckout();
    verifyResult = () => ({ status: 'pending', chapaStatus: 'PENDING', reference: 'CH3' });
    const r4 = await ok.agent.post('/api/v1/me/payments/chapa/check').send({ txRef: ok.txRef }).expect(200);
    expect(r4.body).toMatchObject({ status: 'AWAITING_PAYMENT', failure: null });
  });

  it('closes the attempt when Chapa refuses to start a checkout', async () => {
    const auctionId = await publishedAuction();
    const c = await registerAndSignIn(t);
    const reg = await c.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
    const { ChapaError } = await import('../src/payments/chapa.client');
    (chapa.initialize as jest.Mock).mockRejectedValueOnce(new ChapaError('down'));
    const r = await c.agent.post('/api/v1/me/payments/chapa').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id }).expect(503);
    expect(r.body.code).toBe('PAYMENT_PROVIDER_UNAVAILABLE');
    const p = await t.prisma.payment.findFirstOrThrow({ where: { registrationId: reg.body.id } });
    expect(p.status).toBe('EXPIRED');
    // The customer is never shown the internal error text.
    const check = await c.agent.post('/api/v1/me/payments/chapa/check').send({ txRef: p.reference }).expect(200);
    expect(check.body.failure).toEqual({ kind: 'UNAVAILABLE', reason: null });
  });

  // ---------------------------------------------------------------- refunds

  /** A paid Chapa registration fee with a refund approved by two different staff members. */
  async function approvedChapaRefund(amount?: number) {
    const c = await startedCheckout();
    verifyResult = () => paid();
    await webhook({ event: 'charge.success', merchant_reference: c.txRef }).expect(200);
    const payment = await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } });
    // A Chapa payment needs no phone numbers: the money goes back the way it came.
    const req = await c.agent.post('/api/v1/me/refunds').send({ paymentId: payment.id, originalReference: c.txRef.toLowerCase(), reason: 'I can no longer attend the auction', ...(amount ? { amount } : {}) }).expect(201);
    const reviewer = await createStaff(t, { departments: [{ key: 'REFUNDS' }], name: 'Reviewer' });
    const approver = await createStaff(t, { departments: [{ key: 'REFUNDS' }], permissions: ['refunds.approve'], name: 'Approver' });
    const processor = await createStaff(t, { departments: [{ key: 'FINANCE' }], name: 'Processor' });
    await reviewer.agent.post(`/api/v1/admin/refunds/${req.body.id}/start-review`).expect(200);
    await reviewer.agent.post(`/api/v1/admin/refunds/${req.body.id}/review`).send({ recommendation: 'APPROVE', recommendedAmount: amount ?? 250, note: 'Customer asked before bidding' }).expect(200);
    await approver.agent.post(`/api/v1/admin/refunds/${req.body.id}/approve`).send({ approvedAmount: amount ?? 250, note: 'Approved, no bids' }).expect(200);
    return { ...c, payment, refundId: req.body.id as string, processor };
  }

  it('refunds a Chapa payment through Chapa, and only Chapa’s verify API completes it', async () => {
    const c = await approvedChapaRefund();
    let r = await t.prisma.refund.findUniqueOrThrow({ where: { id: c.refundId } });
    expect(r.destinationPhone).toBe(c.payment.senderPhone);
    const approvedNote = await t.prisma.notification.findFirstOrThrow({ where: { userId: c.user.id, type: 'REFUND' }, orderBy: { createdAt: 'desc' } });
    expect(approvedNote.messageKey).toBe('refund.approvedChapa');

    const started = await c.processor.agent.post(`/api/v1/admin/refunds/${c.refundId}/start-processing`).send({}).expect(200);
    expect(started.body).toMatchObject({ status: 'PROCESSING', method: 'CHAPA', providerRef: 'API-REF1', providerStatus: 'PENDING' });
    const sent = (chapa.refund as jest.Mock).mock.calls[0][0];
    expect(sent).toMatchObject({ paymentReference: 'APchapa123', amount: '250.00' });
    expect(sent.key).toMatch(/^MELR[A-F0-9]{16}$/);
    // Chapa sends the money, so there is no hand transfer to record or confirm.
    const rec = await c.processor.agent.post(`/api/v1/admin/refunds/${c.refundId}/record-transfer`).send({ transferReference: telebirrRef(), transferredAt: new Date().toISOString(), destinationPhone: c.payment.senderPhone });
    expect([400, 401, 403]).toContain(rec.status);

    // A signed refund webhook only makes Mella ask Chapa; a body claiming success does nothing on its own.
    await webhook({ webhook_type: 'refund', event: 'payment.fully_refunded', status: 'fully_refunded', merchant_reference: c.txRef, chapa_reference: 'APchapa123' }).expect(200);
    expect(chapa.verifyRefund).toHaveBeenCalledWith('API-REF1');
    expect((await t.prisma.refund.findUniqueOrThrow({ where: { id: c.refundId } })).status).toBe('PROCESSING');

    refundCheck = () => ({ status: 'success', reference: 'API-REF1', amount: '250.00', chapaStatus: 'SUCCESS' });
    await webhook({ webhook_type: 'refund', event: 'payment.fully_refunded', merchant_reference: c.txRef, chapa_reference: 'APchapa123' }).expect(200);
    r = await t.prisma.refund.findUniqueOrThrow({ where: { id: c.refundId } });
    expect(r).toMatchObject({ status: 'COMPLETED', transferReference: 'API-REF1', providerStatus: 'SUCCESS', completedById: null });
    expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: c.registrationId } })).status).toBe('REFUNDED');
    const sentNote = await t.prisma.notification.findFirstOrThrow({ where: { userId: c.user.id, type: 'REFUND' }, orderBy: { createdAt: 'desc' } });
    expect(sentNote.messageKey).toBe('refund.sentChapa');
    expect(await t.prisma.auditLog.count({ where: { action: 'refund.completed', entityId: c.refundId, actorId: null } })).toBe(1);

    // Chapa repeats itself: nothing changes and Chapa is not asked again.
    (chapa.verifyRefund as jest.Mock).mockClear();
    await webhook({ webhook_type: 'refund', merchant_reference: c.txRef }).expect(200);
    expect(chapa.verifyRefund).not.toHaveBeenCalled();
    expect(chapa.refund).toHaveBeenCalledTimes(1);
    const mine = await c.agent.get('/api/v1/me/refunds').expect(200);
    expect(mine.body[0]).toMatchObject({ status: 'COMPLETED', transferReference: 'API-REF1' });
  });

  it('hands a refund Chapa refuses back to finance with Chapa’s reason, to pay by hand instead', async () => {
    const c = await approvedChapaRefund(100);
    refundResult = () => { throw new ChapaRefused('Payment already fully refunded', 'INVALID_STATE'); };
    const r = await c.processor.agent.post(`/api/v1/admin/refunds/${c.refundId}/start-processing`).send({}).expect(200);
    expect(r.body).toMatchObject({ status: 'APPROVED', processorId: null, providerKey: null, providerStatus: 'INVALID_STATE' });
    const ev = await t.prisma.refundEvent.findFirstOrThrow({ where: { refundId: c.refundId, type: 'CHAPA_REFUND_FAILED' } });
    expect(ev).toMatchObject({ fromStatus: 'PROCESSING', toStatus: 'APPROVED', note: 'Payment already fully refunded', actorId: null });
    expect((chapa.refund as jest.Mock).mock.calls[0][0].amount).toBe('100.00');

    const manual = await c.processor.agent.post(`/api/v1/admin/refunds/${c.refundId}/start-processing`).send({ method: 'MANUAL' }).expect(200);
    expect(manual.body).toMatchObject({ status: 'PROCESSING', method: 'MANUAL', providerKey: null });
    expect(chapa.refund).toHaveBeenCalledTimes(1);
  });

  it('keeps a refund going when Chapa cannot be reached, and sends it again only if Chapa never got it', async () => {
    const c = await approvedChapaRefund();
    refundResult = () => { throw new ChapaError('Chapa could not be reached'); };
    const r = await c.processor.agent.post(`/api/v1/admin/refunds/${c.refundId}/start-processing`).send({}).expect(200);
    expect(r.body).toMatchObject({ status: 'PROCESSING', method: 'CHAPA', providerRef: null });

    // Chapa has nothing for this payment: the sweep sends it again.
    refundResult = () => ({ status: 'success', reference: 'API-REF2', amount: '250.00', chapaStatus: 'SUCCESS' });
    const service = t.app.get(ChapaPaymentsService);
    await service.sweep(new Date(Date.now() + 10 * 60_000));
    expect(chapa.findRefunds).toHaveBeenCalledWith('APchapa123', expect.any(Date));
    expect(await t.prisma.refund.findUniqueOrThrow({ where: { id: c.refundId } })).toMatchObject({ status: 'COMPLETED', transferReference: 'API-REF2' });
    expect(chapa.refund).toHaveBeenCalledTimes(2);
  });

  it('adopts the refund an unanswered request created at Chapa instead of refunding twice', async () => {
    const c = await approvedChapaRefund();
    refundResult = () => { throw new ChapaError('timeout'); };
    await c.processor.agent.post(`/api/v1/admin/refunds/${c.refundId}/start-processing`).send({}).expect(200);
    // The request did reach Chapa. An older failed refund and another amount are not ours.
    refundsAtChapa = () => [
      { status: 'failed', reference: 'API-OLD', paymentReference: 'APchapa123', amount: '250.00' },
      { status: 'success', reference: 'API-OTHER', paymentReference: 'APchapa123', amount: '10.00' },
      { status: 'success', reference: 'API-LANDED', paymentReference: 'APchapa123', amount: '250.00', chapaStatus: 'SUCCESS' },
    ];
    await t.app.get(ChapaPaymentsService).sweep(new Date(Date.now() + 10 * 60_000));
    expect(chapa.refund).toHaveBeenCalledTimes(1);
    expect(await t.prisma.refund.findUniqueOrThrow({ where: { id: c.refundId } })).toMatchObject({ status: 'COMPLETED', transferReference: 'API-LANDED' });
  });

  /** A paid online fee where Mella bore Chapa's 2.5% (6.25 ETB of 250), as on the live site. */
  async function paidWithMellaFee() {
    const c = await startedCheckout();
    verifyResult = () => ({ ...paid('250.00'), fee: '6.25' });
    await webhook({ merchant_reference: c.txRef }).expect(200);
    const payment = await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } });
    return { ...c, payment };
  }

  it('does not refund Chapa’s fee when the customer asks for a refund', async () => {
    const c = await paidWithMellaFee();
    expect(c.payment.providerFee?.toString()).toBe('6.25');
    const tooMuch = await c.agent.post('/api/v1/me/refunds').send({ paymentId: c.payment.id, originalReference: c.txRef, reason: 'I can no longer attend the auction', amount: 250 }).expect(400);
    expect(tooMuch.body.message).toContain('at most 243.75 ETB');
    const req = await c.agent.post('/api/v1/me/refunds').send({ paymentId: c.payment.id, originalReference: c.txRef, reason: 'I can no longer attend the auction' }).expect(201);
    expect(req.body.requestedAmount).toBe('243.75');
    expect(req.body.originalAmount).toBe('250');

    const reviewer = await createStaff(t, { departments: [{ key: 'REFUNDS' }] });
    const approver = await createStaff(t, { departments: [{ key: 'REFUNDS' }], permissions: ['refunds.approve'] });
    const processor = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
    await reviewer.agent.post(`/api/v1/admin/refunds/${req.body.id}/start-review`).expect(200);
    await reviewer.agent.post(`/api/v1/admin/refunds/${req.body.id}/review`).send({ recommendation: 'APPROVE', recommendedAmount: 250, note: 'Full please' }).expect(400);
    await reviewer.agent.post(`/api/v1/admin/refunds/${req.body.id}/review`).send({ recommendation: 'APPROVE', recommendedAmount: 243.75, note: 'Fee is kept' }).expect(200);
    const detail = await approver.agent.get(`/api/v1/admin/refunds/${req.body.id}`).expect(200);
    expect(detail.body.refundableAmount).toBe('243.75');
    await approver.agent.post(`/api/v1/admin/refunds/${req.body.id}/approve`).send({ approvedAmount: 250, note: 'Approved in full' }).expect(400);
    await approver.agent.post(`/api/v1/admin/refunds/${req.body.id}/approve`).send({ approvedAmount: 243.75, note: 'Approved, fee kept' }).expect(200);
    await processor.agent.post(`/api/v1/admin/refunds/${req.body.id}/start-processing`).send({}).expect(200);
    expect((chapa.refund as jest.Mock).mock.calls[0][0].amount).toBe('243.75');
  });

  it('takes the fee off a customer refund approved in full before this rule existed', async () => {
    const c = await paidWithMellaFee();
    const req = await c.agent.post('/api/v1/me/refunds').send({ paymentId: c.payment.id, originalReference: c.txRef, reason: 'I can no longer attend the auction' }).expect(201);
    // As on the live site: approved for 250 earlier, Chapa refused, back to APPROVED. The fee was not stored then.
    await t.prisma.refund.update({ where: { id: req.body.id }, data: { status: 'APPROVED', approvedAmount: 250, approvedAt: new Date() } });
    await t.prisma.payment.update({ where: { id: c.payment.id }, data: { providerFee: null } });
    // The migration fills the fee in from the payment's confirmation event.
    const sql = readFileSync(join(__dirname, '../prisma/migrations/20261209120000_chapa_payment_fee/migration.sql'), 'utf8');
    await t.prisma.$executeRawUnsafe(sql.slice(sql.indexOf('UPDATE "Payment"')));
    expect((await t.prisma.payment.findUniqueOrThrow({ where: { id: c.payment.id } })).providerFee?.toString()).toBe('6.25');

    const processor = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
    const r = await processor.agent.post(`/api/v1/admin/refunds/${req.body.id}/start-processing`).send({}).expect(200);
    expect(r.body.approvedAmount).toBe('243.75');
    expect((chapa.refund as jest.Mock).mock.calls[0][0].amount).toBe('243.75');
    const ev = await t.prisma.refundEvent.findFirstOrThrow({ where: { refundId: req.body.id, type: 'AMOUNT_ADJUSTED' } });
    expect(ev.note).toContain('6.25 ETB');
  });

  it('asks Chapa for the fee when it was never stored, and explains Chapa’s balance refusal in birr', async () => {
    const c = await paidWithMellaFee();
    await t.prisma.payment.update({ where: { id: c.payment.id }, data: { providerFee: null } });
    await t.prisma.paymentEvent.deleteMany({ where: { paymentId: c.payment.id } }).catch(() => undefined);
    const req = await c.agent.post('/api/v1/me/refunds').send({ paymentId: c.payment.id, originalReference: c.txRef, reason: 'I can no longer attend the auction' }).expect(201);
    expect(req.body.requestedAmount).toBe('243.75');
    expect(chapa.verify).toHaveBeenCalledWith(c.txRef);

    const { readableRefusal } = await import('../src/payments/refunds.service');
    expect(readableRefusal('Refund amount exceeds available balance. Available: 4875, Requested: 5000')).toContain('at most 48.75 ETB');
  });

  it('still asks for phone numbers on a Telebirr refund', async () => {
    const c = await startedCheckout();
    verifyResult = () => paid();
    await webhook({ merchant_reference: c.txRef }).expect(200);
    const payment = await t.prisma.payment.findFirstOrThrow({ where: { reference: c.txRef } });
    await t.prisma.payment.update({ where: { id: payment.id }, data: { provider: 'TELEBIRR_MANUAL' } });
    const res = await c.agent.post('/api/v1/me/refunds').send({ paymentId: payment.id, originalReference: c.txRef, reason: 'I can no longer attend the auction' }).expect(400);
    expect(Object.keys(res.body.fieldErrors ?? {})).toEqual(expect.arrayContaining(['customerPhone']));
  });

  // ---------------------------------------------------------------- cancelled auctions

  /**
   * An auction with `n` bidders who each paid the 250 ETB fee online (Mella bore Chapa's 6.25 ETB fee),
   * and a manager's request to cancel it, waiting for approval.
   */
  async function cancelRequestedWithChapaBidders(n: number) {
    const manager = await createStaff(t, { departments: [{ key: 'AUCTIONS' }] });
    const created = await manager.agent.post('/api/v1/admin/auctions').send(auctionPayload()).expect(201);
    const auctionId = created.body.id as string;
    await manager.agent.post(`/api/v1/admin/auctions/${auctionId}/images`).attach('images', PNG, 'photo.png').expect(201);
    await manager.agent.post(`/api/v1/admin/auctions/${auctionId}/publish`).expect(200);
    verifyResult = (txRef) => ({ ...paid('250.00'), fee: '6.25', reference: `AP${txRef.slice(3, 15)}` });
    const bidders = [];
    for (let i = 0; i < n; i++) {
      const c = await registerAndSignIn(t);
      const reg = await c.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
      const start = await c.agent.post('/api/v1/me/payments/chapa').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id }).expect(201);
      await webhook({ merchant_reference: start.body.txRef }).expect(200);
      bidders.push({ ...c, registrationId: reg.body.id as string, txRef: start.body.txRef as string });
    }
    const cancel = await manager.agent.post(`/api/v1/admin/auctions/${auctionId}/cancel`).send({ reason: 'The seller withdrew the item' }).expect(200);
    expect(cancel.body).toMatchObject({ cancelled: false, approvalRequired: true });
    const approver = await createStaff(t, { departments: [{ key: 'AUCTIONS' }], permissions: ['approvals.auctions'], name: 'Approver' });
    const approve = () => approver.agent.post(`/api/v1/admin/approvals/${cancel.body.approvalId}/approve`).send({ note: 'Agreed' }).expect(200);
    return { auctionId, bidders, approver, approvalId: cancel.body.approvalId as string, approve };
  }

  const refundsOf = (auctionId: string) => t.prisma.refund.findMany({ where: { payment: { auctionId } }, orderBy: { createdAt: 'asc' } });
  const sentRefunds = () => (chapa.refund as jest.Mock).mock.calls.map((c) => c[0] as { paymentReference: string; amount: string; key: string });

  it('refunds every online fee of a cancelled auction at once, without Chapa’s fee, one Chapa call at a time', async () => {
    const a = await cancelRequestedWithChapaBidders(3);
    const request = await t.prisma.approvalRequest.findUniqueOrThrow({ where: { id: a.approvalId } });
    expect((request.payload as Record<string, unknown>).refunds).toBe('3 · 731.25 ETB: 3 sent through Chapa automatically (731.25 ETB)');
    let n = 0;
    refundResult = () => ({ status: 'pending', reference: `API-CANCEL${++n}`, chapaStatus: 'PENDING' });

    await a.approve();
    await queue.drain(); // the approval already woke the queue: this waits for that run

    // Approved with the cancellation, nobody else's approval, and sent through Chapa straight away.
    const refunds = await refundsOf(a.auctionId);
    expect(refunds).toHaveLength(3);
    for (const r of refunds) {
      expect(r).toMatchObject({ status: 'PROCESSING', method: 'CHAPA', origin: 'AUCTION_CANCELLED', approverId: a.approver.user.id, reviewerId: null, processorId: null, providerStatus: 'PENDING' });
      expect(r.approvedAmount?.toString()).toBe('243.75');
      expect(r.providerRef).toMatch(/^API-CANCEL\d$/);
    }
    const sent = sentRefunds();
    expect(sent).toHaveLength(3);
    expect(sent.map((x) => x.amount)).toEqual(['243.75', '243.75', '243.75']);
    expect(new Set(sent.map((x) => x.key)).size).toBe(3);
    expect(new Set(sent.map((x) => x.paymentReference)).size).toBe(3);
    // Paced: a pause after each Chapa call.
    expect(queue.sleep).toHaveBeenCalledWith(7);
    expect((queue.sleep as jest.Mock).mock.calls.length).toBeGreaterThanOrEqual(3);

    const events = await t.prisma.refundEvent.findMany({ where: { refundId: refunds[0].id }, orderBy: { createdAt: 'asc' } });
    expect(events.map((e) => e.type)).toEqual(['REQUESTED', 'APPROVED', 'PROCESSING_STARTED', 'CHAPA_REFUND_SENT']);
    const note = await t.prisma.notification.findFirstOrThrow({ where: { userId: a.bidders[0].user.id, type: 'REFUND' } });
    expect(note.messageKey).toBe('refund.cancelledChapaFee');
    expect(note.body).toContain('243.75 ETB');
    expect(note.body).toContain('(6.25 ETB)');
    expect(await t.prisma.auditLog.count({ where: { action: 'refund.approved', actorId: a.approver.user.id } })).toBe(3);

    // Chapa finishes them: the queue's re-check (or Chapa's webhook) completes each one.
    refundCheck = (ref) => ({ status: 'success', reference: ref, amount: '243.75', chapaStatus: 'SUCCESS' });
    await queue.drain(new Date(Date.now() + 3 * 60_000));
    expect((await refundsOf(a.auctionId)).map((r) => r.status)).toEqual(['COMPLETED', 'COMPLETED', 'COMPLETED']);
    for (const b of a.bidders) expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: b.registrationId } })).status).toBe('REFUNDED');
    expect(chapa.refund).toHaveBeenCalledTimes(3);
  });

  it('stops when Chapa says “too many requests” and carries on later, without marking anything failed', async () => {
    const a = await cancelRequestedWithChapaBidders(3);
    let calls = 0;
    refundResult = () => {
      calls++;
      if (calls === 2) throw new ChapaBusy(60_000);
      return { status: 'success', reference: `API-BUSY${calls}`, amount: '243.75', chapaStatus: 'SUCCESS' };
    };
    await a.approve();
    await queue.drain();

    // One went, Chapa said "slow down" on the second, and the third was not even tried.
    expect(chapa.refund).toHaveBeenCalledTimes(2);
    expect(queue.pauseLeft()).toBeGreaterThan(50_000);
    let refunds = await refundsOf(a.auctionId);
    expect(refunds.map((r) => r.status).sort()).toEqual(['COMPLETED', 'PROCESSING', 'PROCESSING']);
    expect(await t.prisma.refundEvent.count({ where: { type: 'CHAPA_REFUND_FAILED' } })).toBe(0);
    await queue.drain();
    expect(chapa.refund).toHaveBeenCalledTimes(2); // still paused

    // After the pause: the untried one is sent; the one Chapa refused to take is looked up first, then sent.
    await queue.drain(new Date(Date.now() + 5 * 60_000));
    refunds = await refundsOf(a.auctionId);
    expect(refunds.map((r) => r.status)).toEqual(['COMPLETED', 'COMPLETED', 'COMPLETED']);
    expect(chapa.refund).toHaveBeenCalledTimes(4);
    expect(chapa.findRefunds).toHaveBeenCalledTimes(1);
    // The retry used the same key as the attempt Chapa turned away.
    const keys = sentRefunds().map((x) => x.key);
    expect(keys[3]).toBe(keys[1]);
  });

  it('pauses after Chapa fails to answer several times in a row, leaving the rest waiting', async () => {
    const a = await cancelRequestedWithChapaBidders(4);
    refundResult = () => { throw new ChapaError('Chapa could not be reached'); };
    await a.approve();
    await queue.drain();
    expect(chapa.refund).toHaveBeenCalledTimes(3);
    expect(queue.pauseLeft()).toBeGreaterThan(0);
    const refunds = await refundsOf(a.auctionId);
    expect(refunds.every((r) => r.status === 'PROCESSING' && r.method === 'CHAPA')).toBe(true);
    expect(refunds.filter((r) => r.providerCheckedAt === null)).toHaveLength(1);
  });

  it('hands back only the refund Chapa refuses; the others go on', async () => {
    const a = await cancelRequestedWithChapaBidders(2);
    const refused = a.bidders[0].txRef;
    refundResult = (i) => {
      if (i.paymentReference === `AP${refused.slice(3, 15)}`) throw new ChapaRefused('Payment is not refundable', 'INVALID_STATE');
      return { status: 'pending', reference: 'API-OK', chapaStatus: 'PENDING' };
    };
    await a.approve();
    await queue.drain();
    const byPayment = await t.prisma.refund.findMany({ include: { payment: { select: { reference: true } } } });
    const first = byPayment.find((r) => r.payment.reference === refused)!;
    const second = byPayment.find((r) => r.payment.reference !== refused)!;
    expect(first).toMatchObject({ status: 'APPROVED', providerKey: null, providerStatus: 'INVALID_STATE' });
    expect(second).toMatchObject({ status: 'PROCESSING', providerRef: 'API-OK' });
    const ev = await t.prisma.refundEvent.findFirstOrThrow({ where: { refundId: first.id, type: 'CHAPA_REFUND_FAILED' } });
    expect(ev.note).toBe('Payment is not refundable');
  });

  it('never sends one refund twice, even when several callers reach it at the same moment', async () => {
    const c = await approvedChapaRefund();
    // Queued as a cancelled auction's refund would be: PROCESSING with a key, never sent.
    await t.prisma.refund.update({ where: { id: c.refundId }, data: { status: 'PROCESSING', method: 'CHAPA', providerKey: 'MELR00000000000000AA', processingStartedAt: new Date() } });
    refundResult = () => new Promise((resolve) => setTimeout(() => resolve({ status: 'pending', reference: 'API-ONCE', chapaStatus: 'PENDING' }), 50));
    const refunds = t.app.get(RefundsService);
    const [one, two] = await Promise.all([refunds.settleChapa(c.refundId), refunds.settleChapa(c.refundId), queue.drain(), refunds.settleChapaFor([c.txRef])]);
    // Whoever claimed it first sent it; everyone else stood back.
    expect(chapa.refund).toHaveBeenCalledTimes(1);
    expect([one.outcome, two.outcome].filter((o) => o !== 'skipped').length).toBeLessThanOrEqual(1);
    expect(await t.prisma.refund.findUniqueOrThrow({ where: { id: c.refundId } })).toMatchObject({ providerRef: 'API-ONCE' });
  });

  it('refunds a fee verified after the cancellation the same way', async () => {
    const a = await cancelRequestedWithChapaBidders(1);
    // A second bidder had started paying before the cancellation; Chapa confirms it afterwards.
    const late = await registerAndSignIn(t);
    const reg = await late.agent.post(`/api/v1/auctions/${a.auctionId}/register`).expect(201);
    const start = await late.agent.post('/api/v1/me/payments/chapa').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id }).expect(201);
    let n = 0;
    refundResult = () => ({ status: 'pending', reference: `API-LATE${++n}`, chapaStatus: 'PENDING' });
    await a.approve();
    await webhook({ merchant_reference: start.body.txRef }).expect(200);
    await queue.drain();
    const r = await t.prisma.refund.findFirstOrThrow({ where: { userId: late.user.id } });
    expect(r).toMatchObject({ status: 'PROCESSING', method: 'CHAPA', approverId: null });
    expect(r.providerRef).toMatch(/^API-LATE\d$/);
    expect(r.approvedAmount?.toString()).toBe('243.75');
  });
});
