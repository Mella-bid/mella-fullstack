import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { AppConfig, CONFIG } from '../config/configuration';

/** A button under a message: copies text, or opens a page of the site as the Mini App (https only). */
export type BotButton = { label: string } & ({ copy: string } | { openApp: string });

/** Sends messages as the Mella bot. Telegram only delivers to people who allowed the bot to write to them. */
@Injectable()
export class TelegramBotService implements OnApplicationBootstrap {
  private readonly logger = new Logger('TelegramBot');

  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  onApplicationBootstrap() {
    if (this.config.isTest) return;
    void this.setMenuButton();
    void this.setWebhook();
  }

  /**
   * The secret Telegram sends back in a header with every webhook call, so nobody else can post fake updates.
   * Derived from the bot token (allowed characters: letters, digits, "_" and "-"), so there is nothing extra to set.
   */
  get webhookSecret(): string | undefined {
    const token = this.config.telegramBotToken;
    return token ? createHmac('sha256', token).update('mella:telegram-webhook').digest('hex') : undefined;
  }

  /** True only when the header carries this bot's webhook secret. */
  isWebhookCall(header: string | undefined): boolean {
    const secret = this.webhookSecret;
    if (!secret || !header) return false;
    const a = Buffer.from(secret);
    const b = Buffer.from(header);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** Asks Telegram to deliver the bot's messages to TELEGRAM_WEBHOOK_URL (only when it is set). */
  async setWebhook(): Promise<boolean> {
    const url = this.config.telegramWebhookUrl;
    if (!url || !this.webhookSecret) return false;
    const ok = (await this.call('setWebhook', { url, secret_token: this.webhookSecret, allowed_updates: ['message'], max_connections: 20 })) === 200;
    if (ok) this.logger.log('Telegram webhook set');
    return ok;
  }

  /** A page of the public site, or undefined without https: Telegram refuses any other address. */
  siteUrl(path: string): string | undefined {
    const origin = this.config.corsOrigins[0];
    return origin?.startsWith('https://') ? `${origin}${path}` : undefined;
  }

  /** The "Open App" button beside the text box, in every chat with the bot. */
  async setMenuButton(): Promise<boolean> {
    const url = this.siteUrl('/');
    if (!url) return false;
    return (await this.call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Open App', web_app: { url } } })) === 200;
  }

  /** Returns whether Telegram accepted the message. With a photo address, the text becomes its caption (max 1024 characters). */
  async send(telegramId: string, html: string, button?: BotButton, photo?: string): Promise<boolean> {
    const common = {
      chat_id: telegramId, parse_mode: 'HTML',
      ...(button ? { reply_markup: { inline_keyboard: [[{ text: button.label, ...('copy' in button ? { copy_text: { text: button.copy } } : { web_app: { url: button.openApp } }) }]] } } : {}),
    };
    if (photo) {
      const status = await this.call('sendPhoto', { ...common, photo, caption: html });
      if (status !== 400) return status === 200; // 400: Telegram could not use the photo, so send the text alone
    }
    return (await this.call('sendMessage', { ...common, text: html })) === 200;
  }

  /** The HTTP status, or 0 if Telegram was not reached. Never throws, and never logs the token or the content. */
  private async call(method: string, body: object): Promise<number> {
    if (!this.config.telegramBotToken) return 0;
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.config.telegramBotToken}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) this.logger.warn(`Telegram refused ${method} (status ${res.status})`);
      return res.status;
    } catch {
      this.logger.warn('Could not reach Telegram');
      return 0;
    }
  }
}
