import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppConfig, CONFIG } from '../config/configuration';

/** Sends email through Brevo's HTTP API (hosts such as Render block direct mail ports). */
@Injectable()
export class EmailService {
  private readonly logger = new Logger('Email');

  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  get configured() {
    return !!this.config.email;
  }

  /** Returns whether Brevo accepted the email. Never throws, and never logs the key, the address or the text. */
  async sendCode(to: string, subject: string, code: string, footer: string): Promise<boolean> {
    if (!this.config.email) return false;
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': this.config.email.apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { name: 'Mella', email: this.config.email.from },
          to: [{ email: to }],
          subject,
          textContent: `${subject}\n\nYour code: ${code}\n\n${footer}`,
          htmlContent: `<div style="font-family:Arial,sans-serif;max-width:480px;color:#171b4a"><h2>${subject}</h2><p>Your code:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px">${code}</p><p>${footer}</p></div>`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) this.logger.warn(`Brevo refused an email (status ${res.status})`);
      return res.ok;
    } catch {
      this.logger.warn('Could not reach Brevo');
      return false;
    }
  }
}
