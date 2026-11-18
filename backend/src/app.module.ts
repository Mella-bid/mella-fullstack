import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppConfig, CONFIG } from './config/configuration';
import { AppConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { CommonModule } from './common/common.module';
import { RolesGuard } from './common/guards/roles.guard';
import { UsersModule } from './users/users.module';
import { ActivityModule } from './activity/activity.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SessionsModule } from './sessions/sessions.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { ProfileModule } from './profile/profile.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    AppConfigModule,
    ThrottlerModule.forRootAsync({
      inject: [CONFIG],
      useFactory: (c: AppConfig) => ({
        throttlers: [{ name: 'default', ttl: 60_000, limit: c.throttleLimit }],
        skipIf: () => c.isTest, // tests exercise the lockout instead of the per-IP limiter
      }),
    }),
    DatabaseModule,
    CommonModule,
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
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
