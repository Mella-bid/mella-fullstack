import { Equals, IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import {
  IsEmailAddress, IsPhoneNumber, IsStrongPassword,
  MatchesField, NormalizeEmail, NormalizePhone, SUPPORTED_LANGUAGES, TrimString,
} from '../../common/validators';
import type { Language } from '../../common/validators';

export class RegisterDto {
  @TrimString() @IsString() @Length(2, 80, { message: 'Enter your full name (2–80 characters).' })
  @Matches(/^[^<>{}\\[\]\x00-\x1f]+$/, { message: 'Your name contains characters that are not allowed.' })
  fullName: string;

  @NormalizeEmail() @IsEmailAddress() email: string;
  @NormalizePhone() @IsPhoneNumber() phone: string;
  /** Ignored: Telegram is linked only through the Mini App (signed by Telegram). Accepted so older clients keep working. */
  @IsOptional() @IsString() @MaxLength(64) telegramUsername?: string;

  /** The language the person signed up in. */
  @IsOptional() @IsIn(SUPPORTED_LANGUAGES, { message: 'Choose a supported language.' }) preferredLanguage?: Language;

  /** Signing up inside the Telegram Mini App: Telegram's signed init data. The account is linked to it at once. */
  @IsOptional() @IsString() @MaxLength(4096) telegramInitData?: string;

  /** The phone number the person shared from Telegram (signed). When it matches `phone`, the phone counts as verified. */
  @IsOptional() @IsString() @MaxLength(4096) telegramContact?: string;
  @IsStrongPassword() password: string;
  @MatchesField('password') confirmPassword: string;
  @IsBoolean() @Equals(true, { message: 'You need to accept the terms to create an account.' }) acceptTerms: boolean;
}

export class LoginDto {
  @TrimString() @IsString() @IsNotEmpty({ message: 'Enter your email, phone number or Telegram username.' }) @MaxLength(254)
  identifier: string;

  @IsString() @IsNotEmpty({ message: 'Enter your password.' }) @MaxLength(128)
  password: string;

  @IsOptional() @IsBoolean() rememberMe?: boolean;
}

/** Signed Telegram Mini App data (window.Telegram.WebApp.initData). */
export class TelegramInitDataDto {
  @IsString() @IsNotEmpty() @MaxLength(4096) initData: string;
  @IsOptional() @IsBoolean() rememberMe?: boolean;
}

export class ForgotPasswordDto {
  @TrimString() @IsString() @IsNotEmpty({ message: 'Enter your email or phone number.' }) @MaxLength(254) identifier: string;
}

export class ResetPasswordDto extends ForgotPasswordDto {
  @TrimString() @IsString() @Matches(/^[0-9]{6}$/, { message: 'Enter the 6-digit code.' }) code: string;
  @IsStrongPassword() newPassword: string;
  @MatchesField('newPassword') confirmPassword: string;
}

export class CodeDto {
  @TrimString() @IsString() @Matches(/^[0-9]{6}$/, { message: 'Enter the 6-digit code.' }) code: string;
}
