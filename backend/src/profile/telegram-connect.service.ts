import { ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma, TelegramLinkRequest } from '@prisma/client';
import { ActivityService } from '../activity/activity.service';
import { EmailService } from '../auth/email.service';
import { TelegramBotService } from '../auth/telegram-bot.service';
import { generateOpaqueToken, sha256 } from '../common/utils/crypto';
import { RequestContext } from '../common/utils/request-context';
import { Language, toLanguage } from '../common/validators';
import { PrismaService } from '../database/prisma.service';
import { notice } from '../notifications/messages';
import { NotificationsService } from '../notifications/notifications.service';
import { toPublicUser } from '../users/user.mapper';
import { UsersService } from '../users/users.service';

/**
 * "Connect Telegram" from the website, in three steps:
 *  1. The signed-in owner asks for a one-time link: t.me/<bot>?start=<token>. It works once, for 10 minutes.
 *  2. Pressing Start in the bot sends the token to our webhook, with the presser's Telegram id. Telegram
 *     vouches for that id (the webhook carries a secret only Telegram knows). The first presser is kept.
 *  3. The owner sees that Telegram account on the website and approves it. Only then is it linked.
 * So a leaked link alone links nothing: the owner's own signed-in screen must say yes.
 */
export const CONNECT_MINUTES = 10;
const MAX_PER_DAY = 20;
const DAY_MS = 86_400_000;
/** "c_" + 64 random characters: Telegram start parameters allow letters, digits, "_" and "-" (max 64). */
const TOKEN_RE = /^c_[A-Za-z0-9_-]{43,62}$/;

export type ConnectStatus = 'waiting' | 'started' | 'linked' | 'cancelled' | 'expired';

/** The parts of a Telegram update we read (https://core.telegram.org/bots/api#update). */
export interface TelegramUpdate {
  update_id?: number;
  message?: {
    text?: string;
    chat?: { id?: number; type?: string };
    from?: { id?: number; is_bot?: boolean; username?: string; first_name?: string; last_name?: string; language_code?: string };
  };
}

const BOT_TEXT = {
  en: {
    welcome: 'Welcome to Mella! Tap <b>Open App</b> to see the auctions.\n\nTo get your alerts here, open Mella, go to <b>Settings → Telegram</b> and tap <b>Connect Telegram</b>.',
    open: 'Open Mella',
    invalid: 'This link has expired or was already used. In Mella, tap <b>Connect Telegram</b> again for a new one.',
    taken: 'This Telegram account is already connected to another Mella account. Disconnect it there first (<b>Settings → Telegram</b>).',
    almost: 'Almost done! Go back to Mella and tap <b>Yes, that’s me</b> to finish connecting this Telegram account.',
    already: 'This Telegram account is already connected to your Mella account ✅',
    connected: 'Connected ✅\n\nYour Mella alerts will arrive here. When you open Mella in Telegram, you can sign in with one tap.',
    declined: 'The Mella account owner did not approve this connection, so nothing was connected.',
  },
  am: {
    welcome: 'እንኳን ወደ መላ በደህና መጡ! ጨረታዎቹን ለማየት <b>Open App</b> ይንኩ።\n\nማሳወቂያዎችዎ እዚህ እንዲደርሱ መላን ይክፈቱ፣ ወደ <b>ቅንብሮች → ቴሌግራም</b> ይሂዱ እና <b>ቴሌግራም ያገናኙ</b> የሚለውን ይንኩ።',
    open: 'መላን ክፈት',
    invalid: 'ይህ ሊንክ ጊዜው አልፏል ወይም ጥቅም ላይ ውሏል። አዲስ ለማግኘት በመላ ውስጥ <b>ቴሌግራም ያገናኙ</b> የሚለውን እንደገና ይንኩ።',
    taken: 'ይህ የቴሌግራም መለያ ቀድሞውኑ ከሌላ የመላ መለያ ጋር ተገናኝቷል። መጀመሪያ እዚያ ያቋርጡት (<b>ቅንብሮች → ቴሌግራም</b>)።',
    almost: 'ሊጠናቀቅ ነው! ይህን የቴሌግራም መለያ ለማገናኘት ወደ መላ ይመለሱና <b>አዎ፣ እኔ ነኝ</b> የሚለውን ይንኩ።',
    already: 'ይህ የቴሌግራም መለያ ቀድሞውኑ ከመላ መለያዎ ጋር ተገናኝቷል ✅',
    connected: 'ተገናኝቷል ✅\n\nየመላ ማሳወቂያዎችዎ እዚህ ይደርሳሉ። መላን በቴሌግራም ሲከፍቱ በአንድ ንክኪ መግባት ይችላሉ።',
    declined: 'የመላ መለያው ባለቤት ይህን ግንኙነት ስላላጸደቀ ምንም አልተገናኘም።',
  },
} satisfies Record<Language, Record<string, string>>;

const EMAIL_TEXT = {
  en: (who: string) => ({
    subject: 'Telegram connected to your Mella account',
    body: `The Telegram account ${who} was connected to your Mella account. If this was not you, disconnect it in Settings → Telegram and change your password.`,
  }),
  am: (who: string) => ({
    subject: 'ቴሌግራም ከመላ መለያዎ ጋር ተገናኝቷል',
    body: `የቴሌግራም መለያ ${who} ከመላ መለያዎ ጋር ተገናኝቷል። እርስዎ ካልሆኑ በቅንብሮች → ቴሌግራም ውስጥ ያቋርጡት እና የይለፍ ቃልዎን ይቀይሩ።`,
  }),
};

@Injectable()
export class TelegramConnectService {
  private readonly logger = new Logger('TelegramConnect');

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly bot: TelegramBotService,
    private readonly email: EmailService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
  ) {}

  private notFound() {
    return new NotFoundException({ message: 'This Telegram connection was not found. Start again.', code: 'TELEGRAM_CONNECT_NOT_FOUND' });
  }

  private statusOf(row: TelegramLinkRequest, now = new Date()): ConnectStatus {
    if (row.linkedAt) return 'linked';
    if (row.cancelledAt) return 'cancelled';
    if (row.expiresAt <= now) return 'expired';
    return row.startedAt ? 'started' : 'waiting';
  }

  /** What the website shows. The Telegram account is revealed only to the owner, and only once Start was pressed. */
  private async view(row: TelegramLinkRequest) {
    const status = this.statusOf(row);
    const telegram = row.telegramId ? { username: row.telegramUsername, name: row.telegramName } : null;
    let problem: string | undefined;
    if (status === 'started' && row.telegramId) {
      const owner = await this.prisma.user.findUnique({ where: { telegramId: row.telegramId }, select: { id: true } });
      if (owner && owner.id !== row.userId) problem = 'TELEGRAM_ALREADY_LINKED';
    }
    return { id: row.id, status, expiresAt: row.expiresAt, telegram, ...(problem ? { problem } : {}) };
  }

  private async own(userId: string, id: string) {
    const row = await this.prisma.telegramLinkRequest.findFirst({ where: { id, userId } });
    if (!row) throw this.notFound();
    return row;
  }

  /** Step 1: a fresh one-time link. Any earlier open link of this account stops working. */
  async create(userId: string) {
    if (!this.bot.webhookSecret) {
      throw new ServiceUnavailableException({ message: 'Telegram is not set up yet.', code: 'TELEGRAM_NOT_CONFIGURED' });
    }
    const now = new Date();
    await this.prisma.telegramLinkRequest.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - DAY_MS) } } });
    if ((await this.prisma.telegramLinkRequest.count({ where: { userId } })) >= MAX_PER_DAY) {
      throw new ConflictException({ message: 'You have tried to connect Telegram many times today. Try again tomorrow.', code: 'TELEGRAM_CONNECT_LIMIT' });
    }
    await this.prisma.telegramLinkRequest.updateMany({ where: { userId, linkedAt: null, cancelledAt: null }, data: { cancelledAt: now } });
    const token = `c_${generateOpaqueToken()}`.slice(0, 64);
    const row = await this.prisma.telegramLinkRequest.create({
      data: { userId, tokenHash: sha256(token), expiresAt: new Date(now.getTime() + CONNECT_MINUTES * 60_000) },
    });
    return { ...(await this.view(row)), startParam: token };
  }

  status(userId: string, id: string) {
    return this.own(userId, id).then((row) => this.view(row));
  }

  /** Step 3: the owner approves the Telegram account that pressed Start. */
  async confirm(userId: string, id: string, ctx: RequestContext) {
    const row = await this.own(userId, id);
    const status = this.statusOf(row);
    if (status === 'linked') return { ...(await this.view(row)), user: toPublicUser((await this.users.findById(userId))!) };
    if (status !== 'started' || !row.telegramId) {
      throw new ConflictException({ message: 'This connection has expired. Start again.', code: 'TELEGRAM_CONNECT_EXPIRED' });
    }
    const telegramId = row.telegramId;
    const owner = await this.prisma.user.findUnique({ where: { telegramId }, select: { id: true } });
    if (owner && owner.id !== userId) throw this.taken();

    const now = new Date();
    try {
      const done = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.telegramLinkRequest.updateMany({
          where: { id, userId, linkedAt: null, cancelledAt: null, startedAt: { not: null }, expiresAt: { gt: now } },
          data: { linkedAt: now },
        });
        if (claimed.count !== 1) return false;
        // A username belongs to one Telegram account at a time; an older copy on another Mella account is stale.
        if (row.telegramUsername) await tx.user.updateMany({ where: { telegramUsername: row.telegramUsername, id: { not: userId } }, data: { telegramUsername: null } });
        await tx.user.update({ where: { id: userId }, data: { telegramId, telegramUsername: row.telegramUsername, telegramLinkedAt: now } });
        return true;
      });
      if (!done) throw new ConflictException({ message: 'This connection has expired. Start again.', code: 'TELEGRAM_CONNECT_EXPIRED' });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw this.taken();
      throw e;
    }

    const user = (await this.users.findById(userId))!;
    const who = row.telegramUsername ? `@${row.telegramUsername}` : (row.telegramName ?? 'Telegram');
    const lang = toLanguage(user.preferredLanguage);
    await this.activity.log(userId, 'TELEGRAM_CHANGED', ctx, { action: 'linked', via: 'bot', telegramUsername: row.telegramUsername });
    await this.notifications.create(userId, 'SECURITY', notice('account.telegramLinked', { username: row.telegramUsername ? `@${row.telegramUsername}` : '' }));
    const mail = EMAIL_TEXT[lang](who);
    await Promise.all([
      this.bot.send(telegramId, BOT_TEXT[lang].connected, this.openAppButton(lang)),
      this.email.configured ? this.email.sendNotice(user.email, mail.subject, mail.body) : false,
    ]);
    return { ...(await this.view({ ...row, linkedAt: now })), user: toPublicUser(user) };
  }

  /** The owner says "No, that's not me" (or closes the panel): the link stops working. */
  async cancel(userId: string, id: string) {
    const row = await this.own(userId, id);
    const res = await this.prisma.telegramLinkRequest.updateMany({ where: { id, linkedAt: null, cancelledAt: null }, data: { cancelledAt: new Date() } });
    if (res.count === 1 && row.telegramId && row.expiresAt > new Date()) {
      const user = await this.users.findById(userId);
      await this.bot.send(row.telegramId, BOT_TEXT[toLanguage(user?.preferredLanguage)].declined);
    }
    return this.view({ ...row, cancelledAt: row.cancelledAt ?? new Date() });
  }

  private taken() {
    return new ConflictException({ message: 'This Telegram account is already connected to another Mella account. Disconnect it there first.', code: 'TELEGRAM_ALREADY_LINKED' });
  }

  private openAppButton(lang: Language) {
    const url = this.bot.siteUrl('/');
    return url ? { label: BOT_TEXT[lang].open, openApp: url } : undefined;
  }

  /**
   * Step 2, from the webhook: someone pressed Start. Never throws: Telegram retries failed deliveries, and a
   * retry must not do anything twice (a second Start by the same person only repeats the reply).
   */
  async handleUpdate(update: TelegramUpdate): Promise<void> {
    const msg = update?.message;
    const from = msg?.from;
    if (!msg?.text || !from?.id || from.is_bot || msg.chat?.type !== 'private') return;
    const match = /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/.exec(msg.text.trim());
    if (!match) return;

    const telegramId = String(from.id);
    const fallback: Language = from.language_code === 'am' ? 'am' : 'en';
    const payload = match[1];
    if (!payload || !TOKEN_RE.test(payload)) {
      // A plain Start (or an old Mini App share code): say hello and offer the app.
      if (!payload || !payload.startsWith('c_')) {
        await this.bot.send(telegramId, BOT_TEXT[fallback].welcome, this.openAppButton(fallback));
        return;
      }
      await this.bot.send(telegramId, BOT_TEXT[fallback].invalid);
      return;
    }

    const row = await this.prisma.telegramLinkRequest.findUnique({ where: { tokenHash: sha256(payload) }, include: { user: { select: { preferredLanguage: true, telegramId: true } } } });
    const lang = row ? toLanguage(row.user.preferredLanguage) : fallback;
    const t = BOT_TEXT[lang];
    const now = new Date();
    if (!row || row.linkedAt || row.cancelledAt || row.expiresAt <= now || (row.telegramId && row.telegramId !== telegramId)) {
      await this.bot.send(telegramId, t.invalid);
      return;
    }
    if (row.user.telegramId === telegramId) {
      await this.prisma.telegramLinkRequest.updateMany({ where: { id: row.id, linkedAt: null }, data: { telegramId, startedAt: now, linkedAt: now } });
      await this.bot.send(telegramId, t.already, this.openAppButton(lang));
      return;
    }
    const owner = await this.prisma.user.findUnique({ where: { telegramId }, select: { id: true } });
    if (owner) {
      await this.bot.send(telegramId, t.taken);
      // Still recorded, so the owner's screen can say why nothing happened.
    }

    const username = typeof from.username === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(from.username) ? from.username.toLowerCase() : null;
    const name = [from.first_name, from.last_name].filter((p) => typeof p === 'string' && p).join(' ').slice(0, 80) || null;
    // The first Telegram account to press Start keeps the link; anyone later is refused above.
    const claimed = await this.prisma.telegramLinkRequest.updateMany({
      where: { id: row.id, linkedAt: null, cancelledAt: null, OR: [{ telegramId: null }, { telegramId }] },
      data: { telegramId, telegramUsername: username, telegramName: name, startedAt: row.startedAt ?? now },
    });
    if (claimed.count !== 1) {
      await this.bot.send(telegramId, t.invalid);
      return;
    }
    if (!owner) await this.bot.send(telegramId, t.almost);
    this.logger.log({ message: 'telegram connect started', requestId: row.id });
  }

}
