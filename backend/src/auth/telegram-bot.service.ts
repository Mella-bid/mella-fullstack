import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppConfig, CONFIG } from '../config/configuration';

/** Sends messages as the Mella bot. Telegram only delivers to people who allowed the bot to write to them. */
@Injectable()
export class TelegramBotService {
  private readonly logger = new Logger('TelegramBot');

  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  /** Returns whether Telegram accepted the message. Never throws, and never logs the token or the text. */
  async send(telegramId: string, html: string): Promise<boolean> {
    if (!this.config.telegramBotToken) return false;
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.config.telegramBotToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: telegramId, text: html, parse_mode: 'HTML' }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) this.logger.warn(`Telegram refused a message (status ${res.status})`);
      return res.ok;
    } catch {
      this.logger.warn('Could not reach Telegram');
      return false;
    }
  }
}
