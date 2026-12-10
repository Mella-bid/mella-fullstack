import { createHmac } from 'crypto';
import { CHAPA_REF, ChapaClient, chapaPhone, chapaText, fromCents, newChapaReference, toCents, validChapaSignature } from './chapa.client';
import { loadConfiguration } from '../config/configuration';

const SECRET = 'whsec-test-123';
const sign = (data: string) => createHmac('sha256', SECRET).update(data).digest('hex');

describe('Chapa webhook signature', () => {
  const body = { webhook_type: 'payment', event: 'payment.success', merchant_reference: 'MEL0123456789ABCDEF0', status: 'success' };
  const raw = JSON.stringify(body);

  it('accepts x-chapa-signature over the raw body', () => {
    expect(validChapaSignature(SECRET, Buffer.from(raw), body, { 'x-chapa-signature': sign(raw) })).toBe(true);
  });

  it('accepts the re-serialised body in case a proxy re-encoded it', () => {
    const spaced = JSON.stringify(body, null, 2);
    expect(validChapaSignature(SECRET, Buffer.from(spaced), body, { 'x-chapa-signature': sign(raw) })).toBe(true);
  });

  it('ignores chapa-signature: it signs the secret with itself, so it proves nothing about the body', () => {
    const selfSigned = createHmac('sha256', SECRET).update(SECRET).digest('hex');
    expect(validChapaSignature(SECRET, Buffer.from(raw), body, { 'chapa-signature': selfSigned })).toBe(false);
  });

  it('refuses a missing, malformed or wrongly keyed signature', () => {
    expect(validChapaSignature(SECRET, Buffer.from(raw), body, {})).toBe(false);
    expect(validChapaSignature(SECRET, Buffer.from(raw), body, { 'x-chapa-signature': 'not-hex' })).toBe(false);
    const forged = createHmac('sha256', 'other-secret').update(raw).digest('hex');
    expect(validChapaSignature(SECRET, Buffer.from(raw), body, { 'x-chapa-signature': forged })).toBe(false);
  });

  it('refuses a signature for a different body', () => {
    const other = JSON.stringify({ ...body, merchant_reference: 'MELFFFFFFFFFFFFFFFFF' });
    expect(validChapaSignature(SECRET, Buffer.from(raw), body, { 'x-chapa-signature': sign(other) })).toBe(false);
  });
});

describe('Chapa field formats', () => {
  it('sends Ethiopian mobile numbers in international form and leaves others out', () => {
    expect(chapaPhone('+251911223344')).toBe('+251911223344');
    expect(chapaPhone('+251711223344')).toBe('+251711223344');
    expect(chapaPhone('+14155550100')).toBeUndefined();
    expect(chapaPhone(null)).toBeUndefined();
  });

  it('makes references Chapa accepts (at most 20 characters)', () => {
    const refs = new Set(Array.from({ length: 200 }, newChapaReference));
    expect(refs.size).toBe(200);
    for (const r of refs) expect(r).toMatch(CHAPA_REF);
    expect([...refs][0]).toHaveLength(20);
  });

  it('converts birr to cents and back', () => {
    expect(toCents('250.00')).toBe(25000);
    expect(toCents('0.1')).toBe(10);
    expect(fromCents(25000)).toBe('250.00');
    expect(fromCents('10050')).toBe('100.50');
    expect(fromCents(-1)).toBeUndefined();
    expect(fromCents('abc')).toBeUndefined();
  });

  it('strips characters Chapa refuses in titles and descriptions', () => {
    expect(chapaText('Mella — “Espresso” fee!', 16)).toBe('Mella Espresso f');
  });
});

describe('Chapa configuration', () => {
  const base = { DATABASE_URL: 'postgresql://x', JWT_ACCESS_SECRET: 'x'.repeat(40) };

  it('is off without a secret key', () => {
    expect(loadConfiguration(base).chapa).toBeUndefined();
  });

  it('turns on in test mode with a test key', () => {
    const c = loadConfiguration({ ...base, CHAPA_SECRET_KEY: 'CHAPA_TEST_PRIV_abcdefghij123456', CORS_ORIGINS: 'https://mella.example/' });
    expect(c.chapa).toMatchObject({ testMode: true, baseUrl: 'https://api.chapa.global', appUrl: 'https://mella.example', checkoutMinutes: 60 });
  });

  it('refuses a live key unless live payments are switched on explicitly', () => {
    expect(() => loadConfiguration({ ...base, CHAPA_SECRET_KEY: 'CHAPA_LIVE_PRIV_abcdefghij123456' })).toThrow(/LIVE key/);
    expect(loadConfiguration({ ...base, CHAPA_SECRET_KEY: 'CHAPA_LIVE_PRIV_abcdefghij123456', CHAPA_ALLOW_LIVE: 'true' }).chapa?.testMode).toBe(false);
  });

  it('refuses something that is not a Chapa key', () => {
    expect(() => loadConfiguration({ ...base, CHAPA_SECRET_KEY: 'sk_test_123' })).toThrow(/does not look like/);
    // The old v1 keys are for a different API.
    expect(() => loadConfiguration({ ...base, CHAPA_SECRET_KEY: 'CHASECK_TEST-abcdefghij123456' })).toThrow(/does not look like/);
  });
});

describe('ChapaClient against v2 responses', () => {
  const config = loadConfiguration({ DATABASE_URL: 'postgresql://x', JWT_ACCESS_SECRET: 'x'.repeat(40), CHAPA_SECRET_KEY: 'CHAPA_TEST_PRIV_abcdefghij123456' });
  const client = new ChapaClient(config);
  const REF = 'MEL438C5A07680B4FAAB';
  let fetchMock: jest.SpyInstance;
  const reply = (status: number, json: unknown) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(json), { status }));
  const verifyData = (data: Record<string, unknown>) => ({ status: 'success', message: 'Payment verification result', data: { merchant_reference: REF, amount: 10000, currency: 'ETB', service_fee: 0, ...data } });

  beforeEach(() => { fetchMock = jest.spyOn(globalThis, 'fetch'); });
  afterEach(() => fetchMock.mockRestore());

  it('opens a hosted checkout in cents, with the reference as idempotency key, leaving out non-https URLs', async () => {
    reply(200, { status: 'success', message: 'Payment initiated successfully', data: { checkout_url: 'https://checkout.chapa.global/test/payment/hosted/TESTabc' } });
    const r = await client.initialize({ txRef: REF, amount: '250.00', email: 'a@b.c', phone: '+251911000000', returnUrl: 'http://localhost:3000/x', callbackUrl: 'https://api.example/cb', title: 'Mella', description: 'Fee' });
    expect(r.checkoutUrl).toBe('https://checkout.chapa.global/test/payment/hosted/TESTabc');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.chapa.global/v2/payments/hosted');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer CHAPA_TEST_PRIV_abcdefghij123456', 'Idempotency-Key': REF });
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ amount: 25000, currency: 'ETB', merchant_reference: REF, callback_url: 'https://api.example/cb', customer: { phone_number: '+251911000000' } });
    expect(body.return_url).toBeUndefined();
  });

  it('reports Chapa’s refusal as a ChapaError', async () => {
    reply(400, { status: 'error', message: 'Callback URL must start with https://', error: { code: 'INVALID_FORMAT', details: null } });
    await expect(client.initialize({ txRef: REF, amount: '1', title: 'Mella', description: 'x' })).rejects.toThrow(/Callback URL/);
  });

  it('reads an untouched checkout as missing, and a started one as pending', async () => {
    reply(200, verifyData({ status: 'PENDING', chapa_reference: null, payment_method: '' }));
    expect(await client.verify(REF)).toMatchObject({ status: 'missing', amount: '100.00', currency: 'ETB' });
    reply(200, verifyData({ status: 'PENDING', chapa_reference: 'CH123' }));
    expect((await client.verify(REF)).status).toBe('pending');
  });

  it('reads a paid checkout with its amount in birr, Chapa reference and method', async () => {
    reply(200, verifyData({ status: 'SUCCESS', chapa_reference: 'CH0Vn2VASWCi', payment_method: 'telebirr' }));
    expect(await client.verify(REF)).toEqual({ status: 'success', amount: '100.00', fee: '0.00', currency: 'ETB', reference: 'CH0Vn2VASWCi', method: 'telebirr', chapaStatus: 'SUCCESS', reason: undefined });
    // Seen in the sandbox: a 250 ETB checkout where the customer paid Chapa's 2.5% on top.
    reply(200, verifyData({ status: 'SUCCESS', chapa_reference: 'HCCHUCGWGKwS', amount: 25625, service_fee: 625, payment_method: '' }));
    expect(await client.verify(REF)).toMatchObject({ status: 'success', amount: '256.25', fee: '6.25', method: undefined });
  });

  it('reads failed, cancelled and blocked as failed, and an unknown payment as missing', async () => {
    for (const status of ['FAILED', 'CANCELLED', 'BLOCKED']) {
      reply(200, verifyData({ status, chapa_reference: 'CH1', reason: 'declined' }));
      expect(await client.verify(REF)).toMatchObject({ status: 'failed', chapaStatus: status, reason: 'declined' });
    }
    reply(404, { status: 'error', message: 'Payment not found', error: { code: 'NOT_FOUND', details: null } });
    expect((await client.verify(REF)).status).toBe('missing');
  });

  it('refuses an answer about a different payment, and fails loudly when Chapa is down', async () => {
    reply(200, verifyData({ status: 'SUCCESS', merchant_reference: 'MELFFFFFFFFFFFFFFFFF', chapa_reference: 'CH1' }));
    await expect(client.verify(REF)).rejects.toThrow(/different transaction/);
    reply(500, { status: 'error' });
    await expect(client.verify(REF)).rejects.toThrow(/HTTP 500/);
  });

  it('sends a refund in cents with Chapa’s payment reference and our key as idempotency key', async () => {
    reply(200, { status: 'success', data: { chapa_reference: 'API-REF1796762125509', payment_reference: 'HCgQGXQ8DV9n', amount: 100, currency: 'ETB', status: 'success', updated_at: '2026-12-08T20:35:25Z' } });
    const r = await client.refund({ paymentReference: 'HCgQGXQ8DV9n', amount: '1.00', reason: 'Auction cancelled — sorry!', key: 'MELR0123456789ABCDEF' });
    expect(r).toMatchObject({ status: 'success', reference: 'API-REF1796762125509', amount: '1.00', chapaStatus: 'SUCCESS' });
    expect(r.processedAt?.toISOString()).toBe('2026-12-08T20:35:25.000Z');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.chapa.global/v2/refunds');
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe('MELR0123456789ABCDEF');
    expect(JSON.parse(init.body)).toEqual({ payment_reference: 'HCgQGXQ8DV9n', amount: 100, reason: 'Auction cancelled sorry', merchant_reference: 'MELR0123456789ABCDEF' });
  });

  it('tells a refusal (do not retry) from an outage (retry with the same key)', async () => {
    const { ChapaRefused, ChapaError } = await import('./chapa.client');
    const input = { paymentReference: 'X', amount: '5', reason: 'r', key: 'MELR0123456789ABCDEF' };
    reply(409, { status: 'error', message: 'Payment already fully refunded', error: { code: 'INVALID_STATE' } });
    const refused = await client.refund(input).catch((e) => e);
    expect(refused).toBeInstanceOf(ChapaRefused);
    expect(refused).toMatchObject({ message: 'Payment already fully refunded', code: 'INVALID_STATE' });
    reply(502, { status: 'error', message: 'Bad gateway' });
    const outage = await client.refund(input).catch((e) => e);
    expect(outage).toBeInstanceOf(ChapaError);
    expect(outage).not.toBeInstanceOf(ChapaRefused);
  });

  it('reads a refund’s state, ignoring Chapa’s empty 0001-01-01 date', async () => {
    reply(200, { status: 'success', data: { chapa_reference: 'API-REF1', amount: 25000, currency: 'ETB', status: 'PENDING', processed_at: '0001-01-01T00:00:00Z' } });
    expect(await client.verifyRefund('API-REF1')).toEqual({ status: 'pending', reference: 'API-REF1', amount: '250.00', currency: 'ETB', processedAt: undefined, chapaStatus: 'PENDING', reason: undefined });
    reply(200, { status: 'success', data: { chapa_reference: 'API-REF1', amount: 25000, status: 'FAILED', reason: 'Insufficient merchant balance' } });
    expect(await client.verifyRefund('API-REF1')).toMatchObject({ status: 'failed', reason: 'Insufficient merchant balance' });
    reply(404, { status: 'error', message: 'Refund not found' });
    expect(await client.verifyRefund('API-REF1')).toBeNull();
    reply(200, { status: 'success', data: { chapa_reference: 'API-REF9', status: 'SUCCESS' } });
    await expect(client.verifyRefund('API-REF1')).rejects.toThrow(/different refund/);
  });

  it('treats Chapa’s "merchant reference already exists" as an unknown outcome, never a refusal', async () => {
    const { ChapaRefused, ChapaError } = await import('./chapa.client');
    reply(400, { status: 'error', message: 'Merchant reference already exists.', error: { code: 'INVALID_VALUE' } });
    const e = await client.refund({ paymentReference: 'X', amount: '1', reason: 'r', key: 'MELR0123456789ABCDEF' }).catch((x) => x);
    expect(e).toBeInstanceOf(ChapaError);
    expect(e).not.toBeInstanceOf(ChapaRefused);
  });

  it('finds the refunds Chapa holds for a payment since a moment, across pages', async () => {
    const since = new Date('2026-12-08T20:40:00Z');
    reply(200, { status: 'success', data: { refunds: [
      { chapa_reference: 'API-3', payment_reference: 'PAY1', amount: 100, status: 'SUCCESS', created_at: '2026-12-08T20:48:25Z' },
      { chapa_reference: 'API-X', payment_reference: 'OTHER', amount: 100, status: 'SUCCESS', created_at: '2026-12-08T20:47:00Z' },
    ], pagination: { has_more: true, next_cursor: 'https://api.chapa.global/v2/refunds?cursor=abc%3D&limit=50' } } });
    reply(200, { status: 'success', data: { refunds: [
      { chapa_reference: 'API-2', payment_reference: 'PAY1', amount: 100, status: 'PENDING', created_at: '2026-12-08T20:46:05Z' },
      { chapa_reference: 'API-1', payment_reference: 'PAY1', amount: 100, status: 'SUCCESS', created_at: '2026-12-08T20:35:25Z' },
    ], pagination: { has_more: true, next_cursor: 'https://api.chapa.global/v2/refunds?cursor=def&limit=50' } } });
    const found = await client.findRefunds('PAY1', since);
    expect(found.map((f) => [f.reference, f.status])).toEqual([['API-3', 'success'], ['API-2', 'pending']]);
    expect(fetchMock).toHaveBeenCalledTimes(2); // stopped once the list reached back before `since`
    expect(String(fetchMock.mock.calls[1][0])).toContain('cursor=abc%3D');
  });
});

describe('ChapaClient when Chapa says "too many requests" (429)', () => {
  const config = loadConfiguration({ DATABASE_URL: 'postgresql://x', JWT_ACCESS_SECRET: 'x'.repeat(40), CHAPA_SECRET_KEY: 'CHAPA_TEST_PRIV_abcdefghij123456' });
  const input = { paymentReference: 'X', amount: '5', reason: 'r', key: 'MELR0123456789ABCDEF' };
  let fetchMock: jest.SpyInstance;
  beforeEach(() => { fetchMock = jest.spyOn(globalThis, 'fetch'); });
  afterEach(() => { fetchMock.mockRestore(); jest.useRealTimers(); });

  it('reads Retry-After as seconds or as a date', async () => {
    const { retryAfterMs } = await import('./chapa.client');
    expect(retryAfterMs('120')).toBe(120_000);
    expect(retryAfterMs(new Date(1_000_000 + 30_000).toUTCString(), 1_000_000)).toBe(30_000);
    expect(retryAfterMs('soon')).toBeUndefined();
    expect(retryAfterMs(null)).toBeUndefined();
  });

  it('waits 30 s, then doubles up to 10 minutes, with a little random extra; Retry-After wins', async () => {
    const { busyPauseMs } = await import('./chapa.client');
    expect([1, 2, 3, 6, 9].map((n) => busyPauseMs(undefined, n, 0))).toEqual([30_000, 60_000, 120_000, 600_000, 600_000]);
    expect(busyPauseMs(undefined, 1, 1)).toBe(33_000);
    expect(busyPauseMs(5_000, 4, 0)).toBe(5_000);
    expect(busyPauseMs(10 * 3_600_000, 1, 0)).toBe(3_600_000);
  });

  it('pauses every refund call without sending anything, then goes again once the pause is over', async () => {
    jest.useFakeTimers({ now: 1_000_000, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    const { ChapaBusy } = await import('./chapa.client');
    const client = new ChapaClient(config);
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 429, headers: { 'Retry-After': '20' } }));
    const busy = await client.refund(input).catch((e) => e);
    expect(busy).toBeInstanceOf(ChapaBusy);
    expect(busy.retryAfterMs).toBeGreaterThanOrEqual(20_000);
    expect(client.busyFor()).toBeGreaterThanOrEqual(20_000);

    // While paused, refund calls do not reach Chapa at all.
    for (const call of [() => client.refund(input), () => client.verifyRefund('API-REF1'), () => client.findRefunds('X', new Date())]) {
      await expect(call()).rejects.toBeInstanceOf(ChapaBusy);
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);

    jest.setSystemTime(1_000_000 + 23_000);
    expect(client.busyFor()).toBe(0);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ status: 'success', data: { chapa_reference: 'API-REF9', status: 'pending' } }), { status: 200 }));
    await expect(client.refund(input)).resolves.toMatchObject({ status: 'pending', reference: 'API-REF9' });
  });

  it('backs off longer on each 429 in a row, and starts over after a normal answer', async () => {
    jest.useFakeTimers({ now: 5_000_000, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    const client = new ChapaClient(config);
    const busyOnce = async () => {
      fetchMock.mockResolvedValueOnce(new Response('{}', { status: 429 }));
      const e = await client.verify('MEL438C5A07680B4FAAB').catch((x) => x);
      jest.setSystemTime(Date.now() + client.busyFor() + 1);
      return e.retryAfterMs as number;
    };
    const first = await busyOnce();
    const second = await busyOnce();
    expect(first).toBeGreaterThanOrEqual(30_000);
    expect(second).toBeGreaterThanOrEqual(60_000);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ data: null }), { status: 200 }));
    await client.verify('MEL438C5A07680B4FAAB');
    expect(await busyOnce()).toBeLessThan(34_000);
  });
});
