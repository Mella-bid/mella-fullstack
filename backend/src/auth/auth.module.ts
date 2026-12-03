import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { EmailService } from './email.service';
import { EmailVerificationService } from './email-verification.service';
import { OneTimeCodesService } from './one-time-codes.service';
import { PasswordResetService } from './password-reset.service';
import { TelegramBotService } from './telegram-bot.service';
import { AppConfig, CONFIG } from '../config/configuration';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [CONFIG],
      useFactory: (config: AppConfig) => ({ secret: config.jwtAccessSecret, signOptions: { algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, PasswordResetService, TelegramBotService, EmailService, EmailVerificationService, OneTimeCodesService],
  exports: [AuthService, TelegramBotService, EmailService, EmailVerificationService, JwtAuthGuard, JwtModule],
})
export class AuthModule {}
