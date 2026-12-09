import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { AppConfig, CONFIG } from '../config/configuration';
import { PrismaService } from '../database/prisma.service';
import { ChapaClient } from './chapa.client';
import { CHAPA_RECHECK_MS, ChapaStep, RefundsService } from './refunds.service';

/** How often the queue looks for work on its own (besides being woken after a cancellation). */
const POLL_MS = 30_000;
/** One run stops after this long and the next poll carries on, so a run never holds on for hours. */
const MAX_RUN_MS = 15 * 60_000;
/** Answers in a row that leave the outcome unknown (Chapa down, timeouts) before the queue pauses… */
const UNKNOWN_STREAK_LIMIT = 3;
/** …for this long. */
const UNKNOWN_PAUSE_MS = 60_000;
const BATCH = 20;

/**
 * Sends refunds to Chapa and follows them up. The queue is the Refund table itself: a Chapa refund in
 * PROCESSING is either waiting to be sent (no Chapa reference yet) or waiting for Chapa to finish.
 *
 *  - Durable: queued refunds are rows committed with the change that created them (e.g. a cancelled
 *    auction), so a crash or restart loses nothing; the next run picks them up.
 *  - Paced: one Chapa call at a time, `CHAPA_REFUND_INTERVAL_MS` apart (one a second by default).
 *  - Backs off: when Chapa answers 429 the whole queue waits (Retry-After, or 30 s doubling to 10 min);
 *    after several unknown outcomes in a row it waits a minute. Nothing is marked failed for either.
 *  - Never twice: one run at a time in this process, and `settleChapa` claims each refund in the
 *    database before sending it (so a webhook, the sweep or a second server cannot send it too). The
 *    idempotency key and the look-up after a lost answer stop Chapa from refunding twice.
 *
 * Woken after a cancellation commits, every POLL_MS, and by the Chapa sweep.
 */
@Injectable()
export class ChapaRefundQueue implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('ChapaRefundQueue');
  private running: Promise<{ checked: number }> | null = null;
  private again = false;
  private pausedUntil = 0;
  private timer?: NodeJS.Timeout;
  private resumeTimer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly refunds: RefundsService,
    private readonly chapa: ChapaClient,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap() {
    if (this.config.isTest || !this.chapa.enabled) return; // tests call drain() directly
    this.timer = setInterval(() => this.wake(), POLL_MS);
    this.timer.unref();
    this.wake(); // refunds left waiting by a restart
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    if (this.resumeTimer) clearTimeout(this.resumeTimer);
  }

  /** Start working now, without waiting (e.g. right after a cancellation commits). */
  wake(): void {
    if (!this.chapa.enabled) return;
    this.drain().catch((e) => this.logger.error({ message: 'chapa refund queue failed', error: (e as Error).message }));
  }

  /**
   * Works through every refund that is due, then stops. If a run is already going, it is told to go
   * round once more and its result is returned. `now` (tests) decides which re-checks are due and
   * whether a pause is over.
   */
  drain(now?: Date): Promise<{ checked: number }> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      let checked = 0;
      do {
        this.again = false;
        checked += await this.pass(now);
      } while (this.again && this.pauseLeft(now) === 0);
      return { checked };
    })().finally(() => (this.running = null));
    return this.running;
  }

  /** How long the queue must still wait (ms) because Chapa asked it to, or kept failing. */
  pauseLeft(now?: Date): number {
    const at = (now ?? new Date()).getTime();
    return Math.max(0, this.pausedUntil - at, this.chapa.busyFor(at));
  }

  private async pass(now?: Date): Promise<number> {
    const started = Date.now();
    const seen = new Set<string>();
    let checked = 0;
    let unknownStreak = 0;
    while (Date.now() - started < MAX_RUN_MS) {
      const wait = this.pauseLeft(now);
      if (wait > 0) {
        this.resumeIn(wait);
        break;
      }
      const at = now ?? new Date();
      const due = await this.prisma.refund.findMany({
        where: {
          method: 'CHAPA', status: 'PROCESSING', id: { notIn: [...seen] },
          OR: [{ providerCheckedAt: null }, { providerCheckedAt: { lte: new Date(at.getTime() - CHAPA_RECHECK_MS) } }],
        },
        // Never-tried refunds first, oldest first.
        orderBy: [{ providerCheckedAt: { sort: 'asc', nulls: 'first' } }, { processingStartedAt: 'asc' }],
        select: { id: true }, take: BATCH,
      });
      if (!due.length) break;
      for (const { id } of due) {
        seen.add(id);
        const step: ChapaStep = await this.refunds.settleChapa(id).catch((e) => {
          this.logger.warn({ message: 'chapa refund attempt failed', refundId: id, error: (e as Error).message });
          return { outcome: 'unknown' as const };
        });
        if (step.outcome === 'skipped') continue;
        checked++;
        if (step.outcome === 'busy') {
          this.pause(step.retryAfterMs ?? UNKNOWN_PAUSE_MS, now, 'chapa asked to slow down');
          break;
        }
        unknownStreak = step.outcome === 'unknown' ? unknownStreak + 1 : 0;
        if (unknownStreak >= UNKNOWN_STREAK_LIMIT) {
          this.pause(UNKNOWN_PAUSE_MS, now, 'chapa keeps failing to answer');
          break;
        }
        if (this.interval > 0) await this.sleep(this.interval);
      }
    }
    if (checked) this.logger.log({ message: 'chapa refund queue run', checked, pausedForMs: this.pauseLeft(now) });
    return checked;
  }

  private get interval(): number {
    return this.config.chapa?.refundIntervalMs ?? 1000;
  }

  private pause(ms: number, now: Date | undefined, why: string) {
    this.pausedUntil = Math.max(this.pausedUntil, (now ?? new Date()).getTime() + ms);
    this.logger.warn({ message: `chapa refund queue paused: ${why}`, pauseMs: ms });
  }

  /** Wakes the queue when a pause ends (the poll would too, this is just sooner). */
  private resumeIn(ms: number) {
    if (this.config.isTest || this.resumeTimer) return;
    this.resumeTimer = setTimeout(() => {
      this.resumeTimer = undefined;
      this.wake();
    }, ms + 100);
    this.resumeTimer.unref();
  }

  /** The pause between two Chapa calls (its own method so tests can skip the wait). */
  sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
