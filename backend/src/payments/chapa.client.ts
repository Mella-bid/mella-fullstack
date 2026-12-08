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

export class ChapaError extends Error {}

const TIMEOUT_MS = 15_000;

/** Mella's reference for a checkout: "MEL" and 17 upper-case hex characters (Chapa allows 20). */
export const CHAPA_REF = /^MEL[A-F0-9]{17}$/;
export const newChapaReference = () => `MEL${randomBytes(9).toString('hex').slice(0, 17).toUpperCase()}`;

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

  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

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
}
