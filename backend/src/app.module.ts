import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppConfig, CONFIG } from './config/configuration';
import { AppConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { CommonModule } from './common/common.module';
import { RolesGuard } from './common/guards/roles.guard';
import { AppThrottlerGuard, throttlerOptions } from './common/rate-limit';
import { UsersModule } from './users/users.module';
import { ActivityModule } from './activity/activity.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SessionsModule } from './sessions/sessions.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { ProfileModule } from './profile/profile.module';
import { HealthModule } from './health/health.module';
import { AccessModule } from './access/access.module';
import { ApprovalsModule } from './approvals/approvals.module';
import { SettingsModule } from './settings/settings.module';
import { PaymentsModule } from './payments/payments.module';
import { AuctionsModule } from './auctions/auctions.module';
import { OperationsModule } from './operations/operations.module';
import { AnnouncementsModule } from './announcements/announcements.module';

@Module({
  imports: [
    AppConfigModule,
    ThrottlerModule.forRootAsync({
      inject: [CONFIG],
      // Per user when signed in, per IP otherwise, with higher limits for public reads (see common/rate-limit.ts).
      useFactory: (c: AppConfig) => throttlerOptions(c),
    }),
    DatabaseModule,
    CommonModule,
    AccessModule,
    ApprovalsModule,
    SettingsModule,
    PaymentsModule,
    AuctionsModule,
    OperationsModule,
    AnnouncementsModule,
    UsersModule,
    ActivityModule,
    NotificationsModule,
    SessionsModule,
    AuthModule,
    ProfileModule,
    HealthModule,
  ],
  providers: [
    // Order matters: rate-limit → authenticate → authorise.
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
