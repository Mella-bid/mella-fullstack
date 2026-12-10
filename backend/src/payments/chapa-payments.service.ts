import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common';
import { Payment, PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AppConfig, CONFIG } from '../config/configuration';
import { AuditService } from '../audit/audit.service';
import { ActivityService } from '../activity/activity.service';
import { RequestContext } from '../common/utils/request-context';
import { invalid, notFound } from '../common/errors';
import { notice } from '../notifications/messages';
import { ChapaRefundQueue } from './chapa-refund-queue';
import { ChapaClient, ChapaError, chapaPhone, ChapaVerification, newChapaReference } from './chapa.client';
import { PaymentsService } from './payments.service';
import { RiskFlag } from './providers';

/** Where a confirmation request came from. Only Chapa's verify API is trusted, whatever the source. */
export type ConfirmSource = 'webhook' | 'callback' | 'return' | 'sweep';

const CHECKOUTS_PER_HOUR = 10;
/** Chapa's checkout links live 24 hours: until then a started payment may still complete. */
const PENDING_GRACE_MS = 24 * 3_600_000;
/** Abandoned checkouts are re-checked a little past the link's life, to catch a late payment without a webhook. */
const LATE_CHECK_MS = 25 * 3_600_000;
const SWEEP_MS = 5 * 60_000;
/** Payments a confirmed online payment would duplicate. */
const LIVE: PaymentStatus[] = ['APPROVED', 'PENDING_VERIFICATION', 'UNDER_REVIEW', 'INFO_REQUIRED'];

const unavailable = (message: string) => new ServiceUnavailableException({ message, code: 'PAYMENT_PROVIDER_UNAVAILABLE' });

/**
 * Online payments through Chapa's hosted checkout.
 *
 *  1. `startCheckout` records an AWAITING_PAYMENT payment with our own reference (Chapa's merchant_reference) and returns Chapa's checkout page.
 *  2. Chapa's webhook, its callback, the customer's return to Mella and a periodic sweep all call
 *     `confirm`, which asks Chapa's verify API. Whichever arrives first settles it; the rest do nothing.
 *  3. A confirmed payment is approved automatically when the amount is exactly what was due, in ETB,
 *     and nothing else was paid for the same item. Otherwise it waits in the manual finance queue
 *     with risk flags, so a person decides (and refunds if needed).
 */
@Injectable()
export class ChapaPaymentsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('ChapaPayments');
  private timer?: NodeJS.Timeout;
  private sweeping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly chapa: ChapaClient,
    private readonly payments: PaymentsService,
    private readonly audit: AuditService,
    private readonly activity: ActivityService,
    private readonly refundQueue: ChapaRefundQueue,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap() {
    if (this.config.isTest || !this.chapa.enabled) return; // tests call sweep() directly
    this.timer = setInterval(() => void this.sweep(), SWEEP_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  methods() {
    return { chapa: this.chapa.enabled, chapaTestMode: this.config.chapa?.testMode ?? false };
  }

  // ---------------------------------------------------------------- checkout

  async startCheckout(userId: string, dto: { category: 'REGISTRATION_FEE' | 'AUCTION_PAYMENT'; registrationId?: string; auctionId?: string }, ctx: RequestContext) {
    if (!this.chapa.enabled) throw invalid('Online payment is not available right now. Please pay by Telebirr.', 'CHAPA_DISABLED');
    const settings = this.chapa.settings;
    const recent = await this.prisma.payment.count({ where: { userId, provider: 'CHAPA', createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
    if (recent >= CHECKOUTS_PER_HOUR) throw invalid('Too many payment attempts. Please wait a while and try again.', 'SUBMISSION_LIMIT');

    const started = await this.prisma.$transaction(async (tx) => {
      const target = await this.payments.resolveTarget(tx, userId, dto);
      const fresh = new Date(Date.now() - settings.checkoutMinutes * 60_000);
      // Pressing "Pay" twice continues the same checkout instead of opening a second one.
      const open = await tx.payment.findFirst({
        where: {
          userId, provider: 'CHAPA', status: 'AWAITING_PAYMENT', category: dto.category, createdAt: { gt: fresh }, checkoutUrl: { not: null },
          expectedAmount: target.expected,
          ...(target.registrationId ? { registrationId: target.registrationId } : { auctionId: target.auctionId }),
        },
        orderBy: { createdAt: 'desc' },
      });
      if (open) return { payment: open, resumed: true, title: target.title };

      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { phone: true } });
      const p = await tx.payment.create({
        data: {
          userId, category: dto.category, provider: 'CHAPA', status: 'AWAITING_PAYMENT',
          auctionId: target.auctionId, registrationId: target.registrationId,
          expectedAmount: target.expected, submittedAmount: target.expected,
          reference: newChapaReference(), senderPhone: user.phone, transactionDate: new Date(),
        },
      });
      await this.payments.event(tx, p.id, userId, 'CHECKOUT_STARTED', null, 'AWAITING_PAYMENT', null, { provider: 'CHAPA' });
      return { payment: p, resumed: false, title: target.title };
    });

    const p = started.payment;
    if (started.resumed) return this.checkoutView(p);

    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, fullName: true, phone: true } });
    const [firstName, ...rest] = user.fullName.trim().split(/\s+/);
    try {
      const { checkoutUrl } = await this.chapa.initialize({
        txRef: p.reference,
        amount: p.expectedAmount.toFixed(2),
        email: user.email,
        firstName,
        lastName: rest.join(' ') || firstName,
        phone: chapaPhone(user.phone),
        returnUrl: `${settings.appUrl}/dashboard/payments/return?tx_ref=${encodeURIComponent(p.reference)}`,
        callbackUrl: settings.publicApiUrl ? `${settings.publicApiUrl}/api/v1/payments/chapa/callback` : undefined,
        title: 'Mella',
        description: p.category === 'REGISTRATION_FEE' ? 'Auction registration fee' : 'Auction payment',
      });
      const u = await this.prisma.payment.update({ where: { id: p.id }, data: { checkoutUrl } });
      await this.activity.log(userId, 'PAYMENT_SUBMITTED', ctx, { paymentId: p.id, category: p.category, provider: 'CHAPA' });
      return this.checkoutView(u);
    } catch (e) {
      // Nothing was paid: close this attempt so the customer can try again or pay by Telebirr.
      await this.prisma.$transaction(async (tx) => {
        await tx.payment.update({ where: { id: p.id }, data: { status: 'EXPIRED' } });
        await this.payments.event(tx, p.id, null, 'CHECKOUT_FAILED', 'AWAITING_PAYMENT', 'EXPIRED', (e as Error).message.slice(0, 500));
      });
      if (e instanceof ChapaError) throw unavailable('Online payment could not be started. Please try again in a moment, or pay by Telebirr.');
      throw e;
    }
  }

  private checkoutView(p: Payment) {
    return { paymentId: p.id, txRef: p.reference, checkoutUrl: p.checkoutUrl!, status: p.status };
  }

  // ---------------------------------------------------------------- confirmation

  /** The customer is back from Chapa: check now and report where the payment stands. */
  async checkMine(userId: string, txRef: string) {
    const p = await this.prisma.payment.findFirst({ where: { userId, provider: 'CHAPA', reference: txRef } });
    if (!p) throw notFound('Payment');
    let current = p;
    if (p.status === 'AWAITING_PAYMENT' || p.status === 'EXPIRED') {
      current = (await this.confirm(txRef, 'return').catch((e) => {
        if (e instanceof ChapaError) return null; // Chapa unreachable: report what we know; the sweep will settle it
        throw e;
      })) ?? p;
    }
    const full = await this.prisma.payment.findUniqueOrThrow({ where: { id: current.id }, include: { auction: { select: { id: true, title: true } } } });
    return {
      failure: full.status === 'EXPIRED' ? await this.failureOf(full.id) : null,
      paymentId: full.id, txRef: full.reference, status: full.status, category: full.category,
      amount: full.submittedAmount, expectedAmount: full.expectedAmount, paymentMethod: full.paymentMethod,
      auction: full.auction, registrationId: full.registrationId, checkoutUrl: full.status === 'AWAITING_PAYMENT' ? full.checkoutUrl : null,
    };
  }

  /**
   * Why an online payment did not go through, for the customer: Chapa's status and reason when Chapa
   * reported a failure, or EXPIRED when the checkout was simply never finished. Internal errors
   * (Chapa refusing to open a checkout) are reported as UNAVAILABLE, never with their raw text.
   */
  private async failureOf(paymentId: string): Promise<{ kind: 'FAILED' | 'CANCELLED' | 'BLOCKED' | 'EXPIRED' | 'UNAVAILABLE'; reason: string | null }> {
    const e = await this.prisma.paymentEvent.findFirst({
      where: { paymentId, type: { in: ['CHECKOUT_FAILED', 'CHECKOUT_EXPIRED'] } }, orderBy: { createdAt: 'desc' },
    });
    const chapaStatus = String((e?.metadata as { chapaStatus?: unknown } | null)?.chapaStatus ?? '').toUpperCase();
    if (!e || !chapaStatus) return { kind: e?.type === 'CHECKOUT_FAILED' ? 'UNAVAILABLE' : 'EXPIRED', reason: null };
    const kind = chapaStatus === 'CANCELLED' ? 'CANCELLED' : chapaStatus === 'BLOCKED' ? 'BLOCKED' : e.type === 'CHECKOUT_FAILED' ? 'FAILED' : 'EXPIRED';
    return { kind, reason: e.note ?? null };
  }

  /**
   * Settles one checkout from Chapa's own records. Safe to call any number of times, from anywhere:
   * only an AWAITING_PAYMENT or EXPIRED payment can change, and only under a row lock.
   * Throws ChapaError when Chapa cannot be asked (the caller retries later).
   */
  async confirm(txRef: string, source: ConfirmSource): Promise<Payment | null> {
    if (!this.chapa.enabled) return null;
    const p = await this.prisma.payment.findUnique({ where: { provider_reference: { provider: 'CHAPA', reference: txRef } } });
    if (!p) return null;
    if (p.status !== 'AWAITING_PAYMENT' && p.status !== 'EXPIRED') return p;

    const v = await this.chapa.verify(txRef);
    if (v.status !== 'success') return this.notPaid(p, v, source);
    return this.paid(p.id, v, source);
  }

  private async notPaid(p: Payment, v: ChapaVerification, source: ConfirmSource) {
    if (p.status !== 'AWAITING_PAYMENT') return p;
    const age = Date.now() - p.createdAt.getTime();
    const giveUp = v.status === 'failed' || (age > this.chapa.settings.checkoutMinutes * 60_000 && (v.status === 'missing' || age > PENDING_GRACE_MS));
    if (!giveUp) return p;
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.payment.updateMany({ where: { id: p.id, status: 'AWAITING_PAYMENT' }, data: { status: 'EXPIRED' } });
      if (count) await this.payments.event(tx, p.id, null, v.status === 'failed' ? 'CHECKOUT_FAILED' : 'CHECKOUT_EXPIRED', 'AWAITING_PAYMENT', 'EXPIRED', v.reason ?? null, { chapaStatus: v.chapaStatus ?? v.status, source });
      return tx.payment.findUniqueOrThrow({ where: { id: p.id } });
    });
  }

  private async paid(id: string, v: ChapaVerification, source: ConfirmSource) {
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${id}::uuid FOR UPDATE`;
      const p = await tx.payment.findUniqueOrThrow({ where: { id }, include: { auction: true, registration: true } });
      if (p.status !== 'AWAITING_PAYMENT' && p.status !== 'EXPIRED') return { payment: p as Payment, changed: false, approved: false };

      const decimal = (x?: string) => new Prisma.Decimal(x && /^\d+(\.\d+)?$/.test(x) ? x : '0');
      const gross = decimal(v.amount);
      const fee = decimal(v.fee);
      // When the customer is charged Chapa's fee, `amount` is the price plus that fee: what Mella receives is the price.
      const amount = gross.minus(fee).eq(p.expectedAmount) ? gross.minus(fee) : gross;
      const flags: RiskFlag[] = [];
      if (!amount.eq(p.expectedAmount)) flags.push('AMOUNT_MISMATCH');
      if (v.currency && v.currency !== 'ETB') flags.push('CURRENCY_MISMATCH');
      const others = await tx.payment.count({
        where: {
          id: { not: p.id }, status: { in: LIVE }, category: p.category,
          ...(p.registrationId ? { registrationId: p.registrationId } : { auctionId: p.auctionId, userId: p.userId }),
        },
      });
      if (others) flags.push('DUPLICATE_PAYMENT');
      if (!this.stillPayable(p)) flags.push('NOT_PAYABLE');

      const approved = flags.length === 0;
      const now = new Date();
      const u = await tx.payment.update({
        where: { id },
        data: {
          status: approved ? 'APPROVED' : 'PENDING_VERIFICATION',
          // Mella bears the fee only when it was not added on top for the customer.
          submittedAmount: amount, providerFee: amount.eq(gross) ? fee : new Prisma.Decimal(0),
          providerRef: v.reference ?? null, paymentMethod: v.method ?? null, transactionDate: now,
          riskFlags: flags, checkoutUrl: null,
          ...(approved ? { decidedAt: now, verificationNotes: 'Confirmed automatically by Chapa.' } : {}),
        },
      });
      const metadata = { source, chapaReference: v.reference ?? null, method: v.method ?? null, amount: amount.toString(), paidByCustomer: gross.toString(), chapaFee: fee.toString(), currency: v.currency ?? null, testMode: this.chapa.settings.testMode, riskFlags: flags };
      await this.payments.event(tx, id, null, approved ? 'CHAPA_CONFIRMED' : 'CHAPA_HELD', p.status, u.status, null, metadata);

      if (approved) {
        const message = await this.payments.applyApproval(tx, p, u, null, p.userId, true);
        await this.audit.record(null, { action: 'payment.approved', entityType: 'Payment', entityId: id, departmentKey: 'FINANCE', before: { status: p.status }, after: { status: 'APPROVED' }, metadata: { automatic: true, provider: 'CHAPA', ...metadata, reference: p.reference } }, tx);
        await tx.notification.create({ data: { userId: p.userId, type: 'PAYMENT', ...message } });
      } else {
        await this.audit.record(null, { action: 'payment.held_for_review', entityType: 'Payment', entityId: id, departmentKey: 'FINANCE', before: { status: p.status }, after: { status: 'PENDING_VERIFICATION' }, metadata: { provider: 'CHAPA', ...metadata, reference: p.reference } }, tx);
        await tx.notification.create({ data: { userId: p.userId, type: 'PAYMENT', ...notice('payment.chapaHeld', { reference: p.reference }) } });
      }
      return { payment: u, changed: true, approved };
    });
    if (result.changed) this.logger.log({ message: result.approved ? 'chapa payment approved' : 'chapa payment held for review', paymentId: id, source });
    return result.payment;
  }

  /** Whether the item is still waiting for this money (a late or abandoned checkout may be paid after the fact). */
  private stillPayable(p: Payment & { registration: { status: string } | null; auction: { status: string; winnerId: string | null } | null }) {
    if (p.category === 'REGISTRATION_FEE') {
      // A fee for an auction that was cancelled or ended is approved and then refunded by applyApproval.
      if (p.auction && ['CANCELLED', 'CLOSED', 'COMPLETED'].includes(p.auction.status)) return true;
      return p.registration?.status === 'PENDING_PAYMENT';
    }
    return p.auction?.status === 'COMPLETED' && p.auction.winnerId === p.userId;
  }

  /** Settles checkouts nobody came back to and moves Chapa refunds on. Runs every few minutes; also called by tests. */
  async sweep(now = new Date()) {
    if (this.sweeping || !this.chapa.enabled) return { checked: 0 };
    this.sweeping = true;
    let checked = 0;
    try {
      const cutoff = new Date(now.getTime() - this.chapa.settings.checkoutMinutes * 60_000);
      const stale = await this.prisma.payment.findMany({
        where: {
          provider: 'CHAPA',
          OR: [
            { status: 'AWAITING_PAYMENT', createdAt: { lte: cutoff } },
            // Given up, but the link may still be paid: keep asking until it has surely expired at Chapa.
            { status: 'EXPIRED', checkoutUrl: { not: null }, createdAt: { gt: new Date(now.getTime() - LATE_CHECK_MS) }, updatedAt: { lte: new Date(now.getTime() - SWEEP_MS) } },
          ],
        },
        select: { reference: true }, orderBy: { createdAt: 'asc' }, take: 50,
      });
      for (const s of stale) {
        await this.confirm(s.reference, 'sweep').then(() => checked++).catch((e) => this.logger.warn({ message: 'chapa sweep failed', txRef: s.reference, error: (e as Error).message }));
      }
      checked += (await this.refundQueue.drain(now)).checked;
    } finally {
      this.sweeping = false;
    }
    return { checked };
  }
}
