import { Global, Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { TelegramAlertsService } from './telegram-alerts.service';
import { NotificationsController } from './notifications.controller';

@Global()
@Module({ providers: [NotificationsService, TelegramAlertsService], controllers: [NotificationsController], exports: [NotificationsService] })
export class NotificationsModule {}
