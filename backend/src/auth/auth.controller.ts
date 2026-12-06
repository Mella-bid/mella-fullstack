import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { AuthRateLimit } from '../common/rate-limit';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { PasswordResetService } from './password-reset.service';
import { ForgotPasswordDto, LoginDto, RegisterDto, ResetPasswordDto, TelegramInitDataDto } from './dto/auth.dto';
import { AppConfig, CONFIG } from '../config/configuration';
import { AuthUser, CurrentUser, Public } from '../common/decorators';
import { getRequestContext } from '../common/utils/request-context';
import { UsersService } from '../users/users.service';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from './cookies';
import { toPublicUser } from '../users/user.mapper';
import { JwtService } from '@nestjs/jwt';
import { ACCESS_COOKIE } from './cookies';

@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly resets: PasswordResetService,
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @AuthRateLimit({ perAccount: 5, perIp: 30 })
  @Post('register')
  async register(@Body() dto: RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.register(dto, getRequestContext(req));
    setAuthCookies(res, this.config, r, r.session);
    return { user: r.user };
  }

  @Public()
  @AuthRateLimit({ perAccount: 10 })
  @HttpCode(200)
  @Post('login')
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.login(dto, getRequestContext(req));
    setAuthCookies(res, this.config, r, r.session);
    return { user: r.user };
  }

  /** Always answers the same, before looking the account up: it never reveals who has an account. */
  @Public()
  @AuthRateLimit({ perAccount: 10 })
  @HttpCode(200)
  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    this.resets.request(dto.identifier);
    return { ok: true };
  }

  @Public()
  @AuthRateLimit({ perAccount: 10 })
  @HttpCode(200)
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto, @Req() req: Request) {
    return this.resets.reset(dto, getRequestContext(req));
  }

  /** One-tap sign-in inside the Telegram Mini App (customers with a linked Telegram account). */
  @Public()
  @AuthRateLimit({ perAccount: 10 })
  @HttpCode(200)
  @Post('telegram')
  async telegram(@Body() dto: TelegramInitDataDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.telegramSignIn(dto.initData, dto.rememberMe ?? true, getRequestContext(req));
    setAuthCookies(res, this.config, r, r.session);
    return { user: r.user };
  }

  @Public()
  // Keyed by refresh token, so everyone behind a shared IP can stay signed in.
  @AuthRateLimit({ perAccount: 30, perIp: 600 })
  @HttpCode(200)
  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      const r = await this.auth.refresh(req.cookies?.[REFRESH_COOKIE], getRequestContext(req));
      setAuthCookies(res, this.config, r, r.session);
      return { user: r.user };
    } catch (e) {
      clearAuthCookies(res, this.config);
      throw e;
    }
  }

  /** Public so a user with an expired access token can still sign out; identity comes from the cookie if valid. */
  @Public()
  @HttpCode(200)
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token: string | undefined = req.cookies?.[ACCESS_COOKIE];
    if (token) {
      const payload = await this.jwt.verifyAsync<{ sub: string; sid: string }>(token, { ignoreExpiration: true }).catch(() => null);
      if (payload) await this.auth.logout(payload.sid, payload.sub, getRequestContext(req));
    }
    clearAuthCookies(res, this.config);
    return { ok: true };
  }

  @Get('me')
  async me(@CurrentUser() current: AuthUser) {
    const user = await this.users.findById(current.id);
    return { user: toPublicUser(user!) };
  }
}
