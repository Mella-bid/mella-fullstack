import { Body, Controller, Get, Headers, HttpCode, Logger, Param, ParseUUIDPipe, Post, Req, UnauthorizedException } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { TelegramBotService } from '../auth/telegram-bot.service';
import { AuthUser, CurrentUser, Public } from '../common/decorators';
import { getRequestContext } from '../common/utils/request-context';
import { TelegramConnectService, TelegramUpdate } from './telegram-connect.service';

/** "Connect Telegram" from the website: see TelegramConnectService. */
@Controller({ path: 'profile/telegram/connect', version: '1' })
export class TelegramConnectController {
  constructor(private readonly connect: TelegramConnectService) {}

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  create(@CurrentUser() user: AuthUser) {
    return this.connect.create(user.id);
  }

  @Get(':id')
  status(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.connect.status(user.id, id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post(':id/confirm')
  confirm(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.connect.confirm(user.id, id, getRequestContext(req));
  }

  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.connect.cancel(user.id, id);
  }
}

/**
 * Telegram delivers the bot's messages here (setWebhook). Only calls carrying the secret header, which
 * Telegram got from us, are accepted. Every accepted call answers 200, so Telegram does not resend it.
 */
@Controller({ path: 'telegram', version: '1' })
export class TelegramWebhookController {
  private readonly logger = new Logger('TelegramWebhook');

  constructor(private readonly connect: TelegramConnectService, private readonly bot: TelegramBotService) {}

  @Public()
  @SkipThrottle()
  @HttpCode(200)
  @Post('webhook')
  async webhook(@Headers('x-telegram-bot-api-secret-token') secret: string | undefined, @Body() update: TelegramUpdate) {
    if (!this.bot.isWebhookCall(secret)) throw new UnauthorizedException({ message: 'Not from Telegram.', code: 'BAD_SIGNATURE' });
    try {
      await this.connect.handleUpdate(update);
    } catch (e) {
      this.logger.error(`Telegram update failed: ${(e as Error).name}`);
    }
    return { ok: true };
  }
}
