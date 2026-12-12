import { Module } from '@nestjs/common';
import { ProfileService } from './profile.service';
import { ProfileController } from './profile.controller';
import { TelegramConnectService } from './telegram-connect.service';
import { TelegramConnectController, TelegramWebhookController } from './telegram-connect.controller';

@Module({ providers: [ProfileService, TelegramConnectService], controllers: [ProfileController, TelegramConnectController, TelegramWebhookController] })
export class ProfileModule {}
