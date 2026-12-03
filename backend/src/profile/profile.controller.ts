import {
  Body, Controller, Delete, Get, HttpCode, Inject, Patch, Post, Req, Res, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { ProfileService } from './profile.service';
import { ChangeEmailDto, ChangePasswordDto, ChangePhoneDto, UpdateProfileDto } from './dto/profile.dto';
import { CodeDto, TelegramInitDataDto } from '../auth/dto/auth.dto';
import { EmailVerificationService } from '../auth/email-verification.service';
import { AuthUser, CurrentUser } from '../common/decorators';
import { getRequestContext } from '../common/utils/request-context';
import { AppConfig, CONFIG } from '../config/configuration';

const SENSITIVE = { default: { limit: 5, ttl: 60_000 } };

@Controller({ path: 'profile', version: '1' })
export class ProfileController {
  constructor(private readonly profile: ProfileService, private readonly emailVerification: EmailVerificationService, @Inject(CONFIG) private readonly config: AppConfig) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.profile.get(user.id);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto, @Req() req: Request) {
    return this.profile.update(user.id, dto, getRequestContext(req));
  }

  /** Links the Telegram account this Mini App runs in (proved by Telegram's signed init data). */
  @Throttle(SENSITIVE)
  @Post('telegram')
  @HttpCode(200)
  linkTelegram(@CurrentUser() user: AuthUser, @Body() dto: TelegramInitDataDto, @Req() req: Request) {
    return this.profile.linkTelegram(user.id, dto.initData, getRequestContext(req));
  }

  @Delete('telegram')
  unlinkTelegram(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.profile.unlinkTelegram(user.id, getRequestContext(req));
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('email/code')
  sendEmailCode(@CurrentUser() user: AuthUser) {
    return this.emailVerification.send(user.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('email/verify')
  async verifyEmail(@CurrentUser() user: AuthUser, @Body() dto: CodeDto) {
    await this.emailVerification.verify(user.id, dto.code);
    return this.profile.get(user.id);
  }

  @Throttle(SENSITIVE)
  @Patch('email')
  changeEmail(@CurrentUser() user: AuthUser, @Body() dto: ChangeEmailDto, @Req() req: Request) {
    return this.profile.changeEmail(user.id, dto, getRequestContext(req));
  }

  @Throttle(SENSITIVE)
  @Patch('phone')
  changePhone(@CurrentUser() user: AuthUser, @Body() dto: ChangePhoneDto, @Req() req: Request) {
    return this.profile.changePhone(user.id, dto, getRequestContext(req));
  }

  @Throttle(SENSITIVE)
  @HttpCode(200)
  @Post('password')
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto, @Req() req: Request) {
    return this.profile.changePassword(user.id, user.sessionId, dto, getRequestContext(req));
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('avatar')
  @UseInterceptors(FileInterceptor('avatar', { limits: { fileSize: 2 * 1024 * 1024, files: 1 } }))
  uploadAvatar(@CurrentUser() user: AuthUser, @UploadedFile() file: { buffer: Buffer } | undefined, @Req() req: Request) {
    return this.profile.setAvatar(user.id, file, getRequestContext(req));
  }

  @Delete('avatar')
  removeAvatar(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.profile.removeAvatar(user.id, getRequestContext(req));
  }

  /** Avatars are private: only the signed-in owner can fetch their own file. */
  @Get('avatar')
  async avatar(@CurrentUser() user: AuthUser, @Res() res: Response) {
    const { data, mime } = await this.profile.getAvatar(user.id);
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(data);
  }
}
