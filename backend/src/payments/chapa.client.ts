import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppConfig, ChapaConfig, CONFIG } from '../config/configuration';

/**
 * Chapa API v2 (https://docs.chapa.global/docs/v2): hosted checkout, verify, signed webhooks.
 * Amounts travel as integer cents; our reference is Chapa's `merchant_reference` (at most 20 characters).
 */

/** What Chapa's verify endpoint says about one checkout. */
export interface ChapaVerification {
  /**
   * success: paid. pending: the customer is paying (or Chapa awaits an extra step).
   * failed: declined, cancelled or blocked. missing: nothing was ever attempted on this checkout.
   */
  status: 'success' | 'pending' | 'failed' | 'missing';
  /** What the customer paid in birr, e.g. "256.25". Includes Chapa's fee when the customer is charged it. */
  amount?: string;
  /** Chapa's service fee in birr (part of `amount` when the customer pays the fee). */
  fee?: string;
  currency?: string;
  /** Chapa's own reference for the charge. */
  reference?: string;
  method?: string;
  /** Chapa's own status word (SUCCESS, FAILED, CANCELLED, BLOCKED, PENDING, INCOMPLETE, AUTH_NEEDED). */
  chapaStatus?: string;
  /** Why it failed, as Chapa says it (a code such as INSUFFICIENT_FUNDS, or a sentence). */
  reason?: string;
}

/** What Chapa says about one refund. */
export interface ChapaRefund {
  /** success: the money went back. pending: Chapa is still sending it. failed: it will not be sent. */
  status: 'success' | 'pending' | 'failed';
  /** Chapa's reference for the refund (e.g. API-REF1796762125509). */
  reference?: string;
  /** Chapa's reference for the refunded payment. */
  paymentReference?: string;
  /** Refunded amount in birr. */
  amount?: string;
  currency?: string;
  processedAt?: Date;
  createdAt?: Date;
  /** Chapa's own status word. */
  chapaStatus?: string;
  reason?: string;
}

/** Chapa could not be reached or answered oddly: the outcome is unknown, so it is safe to ask again. */
export class ChapaError extends Error {}

/** Chapa answered and said no (bad reference, already refunded, payment not refundable…): asking again will not help. */
export class ChapaRefused extends ChapaError {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

/** Chapa asked us to slow down (HTTP 429): nothing was done, so the same request may be sent again after `retryAfterMs`. */
export class ChapaBusy extends ChapaError {
  constructor(readonly retryAfterMs: number) {
    super(`Chapa asked to slow down; try again in ${Math.ceil(retryAfterMs / 1000)} s`);
  }
}

const TIMEOUT_MS = 15_000;
/** Without a Retry-After, the first pause after a 429; each further 429 in a row doubles it, up to BUSY_MAX_MS. */
const BUSY_FIRST_MS = 30_000;
const BUSY_MAX_MS = 10 * 60_000;
/** The longest Retry-After we honour. */
const RETRY_AFTER_MAX_MS = 60 * 60_000;

/** Retry-After as seconds ("120") or an HTTP date, in milliseconds from `now`. */
export function retryAfterMs(header: string | null | undefined, now = Date.now()): number | undefined {
  if (!header?.trim()) return undefined;
  const seconds = Number(header.trim());
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const at = Date.parse(header);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

/** How long to pause after the `streak`-th 429 in a row (1, 2, …), with up to 10% random extra so retries spread out. */
export function busyPauseMs(retryAfter: number | undefined, streak: number, random = Math.random()): number {
  const base = retryAfter !== undefined ? Math.min(retryAfter, RETRY_AFTER_MAX_MS) : Math.min(BUSY_FIRST_MS * 2 ** Math.max(0, streak - 1), BUSY_MAX_MS);
  return Math.max(1000, Math.round(base * (1 + 0.1 * random)));
}

/** Mella's reference for a checkout: "MEL" and 17 upper-case hex characters (Chapa allows 20). */
export const CHAPA_REF = /^MEL[A-F0-9]{17}$/;
export const newChapaReference = () => `MEL${randomBytes(9).toString('hex').slice(0, 17).toUpperCase()}`;

/** Mella's reference for one attempt to refund through Chapa: "MELR" and 16 upper-case hex characters. */
export const newChapaRefundKey = () => `MELR${randomBytes(8).toString('hex').toUpperCase()}`;

const refundStatus = (raw: string): ChapaRefund['status'] => (raw === 'SUCCESS' ? 'success' : ['FAILED', 'CANCELLED', 'REJECTED', 'REVERSED'].includes(raw) ? 'failed' : 'pending');

/** Chapa sends 0001-01-01 for "not yet". */
function chapaDate(v: unknown): Date | undefined {
  if (typeof v !== 'string') return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2000 ? undefined : d;
}

function parseRefund(d: any): ChapaRefund {
  const raw = String(d?.status ?? '').toUpperCase();
  return {
    status: refundStatus(raw),
    reference: typeof d?.chapa_reference === 'string' && d.chapa_reference ? d.chapa_reference : undefined,
    paymentReference: typeof d?.payment_reference === 'string' && d.payment_reference ? d.payment_reference : undefined,
    amount: fromCents(d?.amount),
    currency: typeof d?.currency === 'string' ? d.currency.toUpperCase() : undefined,
    processedAt: chapaDate(d?.processed_at) ?? (raw === 'SUCCESS' ? chapaDate(d?.updated_at) : undefined),
    createdAt: chapaDate(d?.created_at),
    chapaStatus: raw || undefined,
    reason: typeof d?.reason === 'string' && d.reason.trim() ? d.reason.trim().slice(0, 300) : undefined,
  };
}

/** Chapa wants international form (+2519…). Anything else is left out (the customer types it at checkout). */
export function chapaPhone(phone: string | null | undefined): string | undefined {
  return phone && /^\+251[79]\d{8}$/.test(phone) ? phone : undefined;
}

/** Keeps checkout titles and descriptions to plain characters Chapa accepts. */
export function chapaText(text: string, max: number): string {
  return text.replace(/[^A-Za-z0-9 ._-]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Birr (Decimal string or number) to integer cents. */
export function toCents(amount: string | number): number {
  return Math.round(Number(amount) * 100);
}

/** Integer cents to a birr string with two decimals. */
export function fromCents(cents: unknown): string | undefined {
  const n = typeof cents === 'string' ? Number(cents) : cents;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? (n / 100).toFixed(2) : undefined;
}

/**
 * Checks a webhook's `x-chapa-signature`: lowercase hex HMAC-SHA256 of the raw request body, keyed
 * with the webhook secret. The re-serialised body is also accepted in case a proxy re-encoded it.
 * A valid signature still proves nothing about payment: the event only triggers a verify call.
 */
export function validChapaSignature(secret: string, rawBody: Buffer | string | undefined, parsed: unknown, headers: Record<string, string | string[] | undefined>): boolean {
  const sent = [headers['x-chapa-signature']]
    .flat()
    .filter((v): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v))
    .map((v) => v.toLowerCase());
  if (!sent.length) return false;
  const sign = (data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');
  const expected: string[] = [];
  if (rawBody !== undefined) expected.push(sign(rawBody));
  if (parsed !== undefined) expected.push(sign(JSON.stringify(parsed)));
  return sent.some((s) => expected.some((e) => timingSafeEqual(Buffer.from(s), Buffer.from(e))));
}

/** Only https addresses are accepted by Chapa for return and callback URLs. */
const httpsOrUndefined = (url: string | undefined) => (url && url.startsWith('https://') ? url : undefined);

@Injectable()
export class ChapaClient {
  private readonly logger = new Logger('Chapa');
  /** Chapa said "too many requests": refund calls wait until this time (ms since epoch). */
  private busyUntil = 0;
  /** 429 answers in a row; any other answer resets it. */
  private busyStreak = 0;

  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  /** How long (ms) refund calls must still wait after Chapa asked us to slow down; 0 when they may go. */
  busyFor(now = Date.now()): number {
    return Math.max(0, this.busyUntil - now);
  }

  /** Refund calls are background work: while Chapa is busy they are not sent at all. */
  private holdWhileBusy() {
    const wait = this.busyFor();
    if (wait > 0) throw new ChapaBusy(wait);
  }

  get enabled(): boolean {
    return !!this.config.chapa;
  }

  get settings(): ChapaConfig {
    if (!this.config.chapa) throw new ChapaError('Chapa is not configured');
    return this.config.chapa;
  }

  private async call(method: 'GET' | 'POST', path: string, body?: unknown, idempotencyKey?: string): Promise<{ ok: boolean; status: number; json: any }> {
    const { baseUrl, secretKey } = this.settings;
    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${secretKey}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      throw new ChapaError(`Chapa could not be reached: ${(e as Error).message}`);
    }
    if (res.status === 429) {
      this.busyStreak++;
      const wait = busyPauseMs(retryAfterMs(res.headers.get('retry-after')), this.busyStreak);
      this.busyUntil = Math.max(this.busyUntil, Date.now() + wait);
      this.logger.warn({ message: 'chapa asked to slow down', path: path.split('?')[0], waitMs: wait, streak: this.busyStreak });
      throw new ChapaBusy(wait);
    }
    this.busyStreak = 0;
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
  }

  /** Starts a hosted checkout and returns the page to send the customer to. */
  async initialize(input: {
    txRef: string; amount: string; email?: string; firstName?: string; lastName?: string; phone?: string;
    returnUrl?: string; callbackUrl?: string; title: string; description: string;
  }): Promise<{ checkoutUrl: string }> {
    const body = {
      amount: toCents(input.amount),
      currency: 'ETB',
      merchant_reference: input.txRef,
      customer: { first_name: input.firstName, last_name: input.lastName, email: input.email, phone_number: input.phone },
      return_url: httpsOrUndefined(input.returnUrl),
      callback_url: httpsOrUndefined(input.callbackUrl),
      customization: { title: chapaText(input.title, 16), description: chapaText(input.description, 50) },
    };
    // The reference doubles as the idempotency key: a retried request cannot open a second checkout.
    const r = await this.call('POST', '/v2/payments/hosted', body, input.txRef);
    const url = r.json?.data?.checkout_url;
    if (!r.ok || r.json?.status !== 'success' || typeof url !== 'string') {
      const message = typeof r.json?.message === 'string' ? r.json.message : JSON.stringify(r.json);
      this.logger.warn({ message: 'initialize failed', status: r.status, chapaMessage: message, code: r.json?.error?.code, txRef: input.txRef });
      throw new ChapaError(`Chapa refused the checkout: ${message}`);
    }
    return { checkoutUrl: url };
  }

  /** Asks Chapa what happened to a checkout. This, never a webhook body or a redirect, decides a payment. */
  async verify(txRef: string): Promise<ChapaVerification> {
    const r = await this.call('GET', `/v2/payments/${encodeURIComponent(txRef)}/verify`);
    if (r.status === 404) return { status: 'missing' };
    if (!r.ok) throw new ChapaError(`Chapa verify failed with HTTP ${r.status}`);
    const d = r.json?.data;
    if (!d) return { status: 'missing' };
    if (d.merchant_reference && d.merchant_reference !== txRef) throw new ChapaError('Chapa returned a different transaction');
    const raw = String(d.status ?? '').toUpperCase();
    const reference = typeof d.chapa_reference === 'string' && d.chapa_reference ? d.chapa_reference : undefined;
    const status: ChapaVerification['status'] =
      raw === 'SUCCESS' ? 'success'
      : ['FAILED', 'CANCELLED', 'BLOCKED'].includes(raw) ? 'failed'
      // PENDING with no Chapa reference: the checkout page was never used.
      : raw === 'PENDING' && !reference ? 'missing'
      : 'pending';
    return {
      status,
      amount: fromCents(d.amount),
      fee: fromCents(d.service_fee),
      currency: typeof d.currency === 'string' ? d.currency.toUpperCase() : undefined,
      reference,
      method: typeof d.payment_method === 'string' && d.payment_method ? d.payment_method : undefined,
      chapaStatus: raw || undefined,
      reason: typeof d.reason === 'string' && d.reason.trim() ? d.reason.trim().slice(0, 300) : undefined,
    };
  }

  /**
   * Sends money back for a paid checkout. `paymentReference` is Chapa's reference for the payment
   * (not Mella's). `key` is Mella's reference for this attempt, sent as merchant_reference and
   * idempotency key. Chapa does not replay a repeated key: it answers "Merchant reference already
   * exists" (seen in test mode, 2026-12-08). That means the first request did arrive, so it is
   * reported as an unknown outcome (ChapaError), never as a refusal: see `findRefunds`.
   */
  async refund(input: { paymentReference: string; amount: string; reason: string; key: string }): Promise<ChapaRefund> {
    this.holdWhileBusy();
    const body = { payment_reference: input.paymentReference, amount: toCents(input.amount), reason: chapaText(input.reason, 400) || 'Refund', merchant_reference: input.key };
    const r = await this.call('POST', '/v2/refunds', body, input.key);
    if (r.ok && r.json?.status === 'success' && r.json?.data) return parseRefund(r.json.data);
    const message = typeof r.json?.message === 'string' ? r.json.message : `HTTP ${r.status}`;
    const code = typeof r.json?.error?.code === 'string' ? r.json.error.code : undefined;
    this.logger.warn({ message: 'refund failed', status: r.status, chapaMessage: message, code, key: input.key });
    if (/merchant reference already exists/i.test(message)) throw new ChapaError(`Chapa already has refund ${input.key}`);
    // A 4xx is a decision (or our mistake): retrying will not help. 5xx and odd answers might (429 is ChapaBusy, thrown by `call`).
    if (r.status >= 400 && r.status < 500 && r.status !== 408) throw new ChapaRefused(message, code);
    throw new ChapaError(`Chapa refund failed: ${message}`);
  }

  /** Asks Chapa what happened to a refund (by Chapa's refund reference). */
  async verifyRefund(reference: string): Promise<ChapaRefund | null> {
    this.holdWhileBusy();
    const r = await this.call('GET', `/v2/refunds/${encodeURIComponent(reference)}/verify`);
    if (r.status === 404) return null;
    if (!r.ok || !r.json?.data) throw new ChapaError(`Chapa refund verify failed with HTTP ${r.status}`);
    const v = parseRefund(r.json.data);
    if (v.reference && v.reference !== reference) throw new ChapaError('Chapa returned a different refund');
    return v;
  }

  /**
   * The refunds Chapa holds for one payment, created since `since`. Chapa cannot look a refund up by
   * our reference and does not return it, so after a lost answer this is how we find out whether
   * an attempt went through.
   */
  async findRefunds(paymentReference: string, since: Date): Promise<ChapaRefund[]> {
    this.holdWhileBusy();
    const found: ChapaRefund[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 5; page++) {
      const qs = new URLSearchParams({ limit: '50', payment_reference: paymentReference, ...(cursor ? { cursor } : {}) });
      const r = await this.call('GET', `/v2/refunds?${qs}`);
      if (!r.ok || !Array.isArray(r.json?.data?.refunds)) throw new ChapaError(`Chapa refund list failed with HTTP ${r.status}`);
      const items = (r.json.data.refunds as unknown[]).map(parseRefund);
      found.push(...items.filter((x) => x.paymentReference === paymentReference && (!x.createdAt || x.createdAt >= since)));
      const next = r.json.data.pagination?.next_cursor;
      // Newest first: stop once the page reaches back before `since`.
      if (!r.json.data.pagination?.has_more || typeof next !== 'string' || items.some((x) => x.createdAt && x.createdAt < since)) break;
      cursor = new URL(next, 'https://api.chapa.global').searchParams.get('cursor') ?? undefined;
      if (!cursor) break;
    }
    return found;
  }
}
