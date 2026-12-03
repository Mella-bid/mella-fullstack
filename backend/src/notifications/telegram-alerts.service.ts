import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Notification, Prisma } from '@prisma/client';
import { BotButton, TelegramBotService } from '../auth/telegram-bot.service';
import { CloudinaryImageStore, IMAGE_STORAGE, ImageStorage } from '../common/storage/image-storage';
import { AppConfig, CONFIG } from '../config/configuration';
import { PrismaService } from '../database/prisma.service';

const TICK_MS = 3_000;
/** Telegram allows about 30 messages a second; this stays well below it. */
const BATCH = 20;
/** Older news is left in the app: a late "you were outbid" would only mislead. */
const MAX_AGE_MS = 10 * 60_000;

/** Customers who linked Telegram and want alerts. Staff never get them. */
export const WANTS_TELEGRAM_ALERTS = {
  telegramId: { not: null }, telegramAlerts: true, status: 'ACTIVE', deletedAt: null, roles: { none: { role: { level: { not: 'CUSTOMER' } } } },
} satisfies Prisma.UserWhereInput;

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);
const when = (d: Date) => d.toLocaleString('en-GB', { timeZone: 'Africa/Addis_Ababa', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Passes customers' auction, payment and refund notifications on to their Telegram. It reads saved
 * notifications, so bids and payments never wait for Telegram and rolled-back changes are never announced.
 * Each is claimed before sending: at most one message, even after a crash.
 */
@Injectable()
export class TelegramAlertsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('TelegramAlerts');
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly bot: TelegramBotService, @Inject(CONFIG) private readonly config: AppConfig, @Inject(IMAGE_STORAGE) private readonly storage: ImageStorage) {}

  onApplicationBootstrap() {
    if (this.config.isTest || !this.config.telegramBotToken) return; // tests call tick() directly
    this.timer = setInterval(() => void this.tick().catch((e: Error) => this.logger.warn(`Alerts failed: ${e.name}`)), TICK_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private button(n: Notification): BotButton | undefined {
    const [label, path] = n.type === 'PAYMENT' ? ['See payment', '/dashboard/payments']
      : n.type === 'REFUND' ? ['See refund', '/dashboard/refunds']
      : n.auctionId ? ['Open auction', `/dashboard/auctions/${n.auctionId}`]
      : ['Open Mella', '/dashboard/notifications'];
    return this.openButton(label, path);
  }

  private openButton(label: string, path: string): BotButton | undefined {
    const openApp = this.bot.siteUrl(path);
    return openApp ? { label, openApp } : undefined;
  }

  /** A newly published auction: photo, description, prices and a button to register. Null once registration is over. */
  private async card(auctionId: string) {
    const a = await this.prisma.auction.findUnique({ where: { id: auctionId }, include: { images: { orderBy: { sortOrder: 'asc' }, take: 1 } } });
    const now = new Date();
    if (!a || a.status !== 'PUBLISHED' || (a.registrationClosesAt && a.registrationClosesAt <= now)) return null;
    const etb = (n: Prisma.Decimal) => `${n.toNumber().toLocaleString('en-US')} ETB`;
    const text = [
      `<b>${escape(clip(a.title, 150))}</b>`,
      escape(clip(a.summary, 400)), '',
      `💰 Starting bid: <b>${etb(a.startingBid)}</b>`,
      `🎟 Entry fee: <b>${a.registrationFee.isZero() ? 'Free' : etb(a.registrationFee)}</b>`,
      `🗓 Bidding opens: ${when(a.startsAt)}`,
      `✅ Registration is open${a.registrationClosesAt ? ` until ${when(a.registrationClosesAt)}` : ''}`,
    ].join('\n');
    const img = a.images[0];
    const photo = !img ? undefined
      : img.storage === 'cloudinary' ? (this.storage.get('cloudinary') && CloudinaryImageStore.signedUrl(img.file, 'jpg'))
      : this.bot.siteUrl(`/api/v1/auctions/${a.id}/images/${img.id}`);
    return { text, button: this.openButton('Register to bid', `/dashboard/auctions/${a.id}`), photo };
  }

  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const due = await this.prisma.notification.findMany({
        where: {
          pushedAt: null, createdAt: { gt: new Date(Date.now() - MAX_AGE_MS) }, type: { in: ['AUCTION', 'PAYMENT', 'REFUND'] },
          user: WANTS_TELEGRAM_ALERTS,
        },
        orderBy: { createdAt: 'desc' }, take: BATCH, include: { user: { select: { telegramId: true } } },
      });
      const sent = await Promise.all(due.map(async (n) => {
        const claimed = await this.prisma.notification.updateMany({ where: { id: n.id, pushedAt: null }, data: { pushedAt: new Date() } });
        if (claimed.count === 0) return false;
        if (n.auctionCard && n.auctionId) {
          const card = await this.card(n.auctionId);
          return card ? this.bot.send(n.user.telegramId!, card.text, card.button, card.photo) : false;
        }
        return this.bot.send(n.user.telegramId!, `<b>${escape(n.title)}</b>\n${escape(clip(n.body, 900))}`, this.button(n));
      }));
      return sent.filter(Boolean).length;
    } finally {
      this.running = false;
    }
  }
}
