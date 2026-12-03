import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { AppConfig, CONFIG } from '../config/configuration';
import { AuctionsService } from './auctions.service';

const TICK_MS = 30_000;
const CLOSING_SOON_MS = 15 * 60_000;

/**
 * Time-based transitions that need no human judgement:
 *  - a LIVE auction past its closing time is CLOSED (results still need a person to finalise),
 *  - a PUBLISHED auction whose opening time has come and whose goal is met goes LIVE.
 * It never cancels auctions or touches money: a missed goal is surfaced to staff on the dashboard.
 */
@Injectable()
export class AuctionSchedulerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('AuctionScheduler');
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly auctions: AuctionsService, @Inject(CONFIG) private readonly config: AppConfig) {}

  onApplicationBootstrap() {
    if (this.config.isTest) return; // tests call tick() directly
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now = new Date()) {
    if (this.running) return { closed: 0, opened: 0 };
    this.running = true;
    let closed = 0;
    let opened = 0;
    try {
      const due = await this.prisma.auction.findMany({ where: { status: 'LIVE', endsAt: { lte: now } }, select: { id: true } });
      for (const a of due) {
        await this.auctions.close(null, a.id).then(() => closed++).catch((e) => this.logger.warn({ message: 'auto-close failed', auctionId: a.id, error: e.message }));
      }
      const closing = await this.prisma.auction.findMany({ where: { status: 'LIVE', closingSoonAt: null, endsAt: { gt: now, lte: new Date(now.getTime() + CLOSING_SOON_MS) } }, select: { id: true } });
      for (const a of closing) await this.auctions.remindClosingSoon(a.id, now).catch((e) => this.logger.warn({ message: 'closing reminder failed', auctionId: a.id, error: e.message }));
      const ready = await this.prisma.auction.findMany({ where: { status: 'PUBLISHED', startsAt: { lte: now }, endsAt: { gt: now } }, select: { id: true, registrationGoal: true } });
      const counts = await this.auctions.confirmedCounts(ready.map((a) => a.id));
      for (const a of ready) {
        if ((counts.get(a.id) ?? 0) < a.registrationGoal) continue;
        await this.auctions.openBidding(null, a.id).then(() => opened++).catch((e) => this.logger.warn({ message: 'auto-open failed', auctionId: a.id, error: e.message }));
      }
    } finally {
      this.running = false;
    }
    return { closed, opened };
  }
}
