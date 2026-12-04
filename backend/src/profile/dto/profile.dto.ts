import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import {
  IsEmailAddress, IsPhoneNumber, IsStrongPassword,
  MatchesField, NormalizeEmail, NormalizePhone, SUPPORTED_LANGUAGES, TrimString,
} from '../../common/validators';
import type { Language } from '../../common/validators';

export class UpdateProfileDto {
  @IsOptional() @TrimString() @IsString() @Length(2, 80, { message: 'Enter your full name (2–80 characters).' })
  @Matches(/^[^<>{}\\[\]\x00-\x1f]+$/, { message: 'Your name contains characters that are not allowed.' })
  fullName?: string;

  /** Send auction, payment and refund news to the linked Telegram account. */
  @IsOptional() @IsBoolean() telegramAlerts?: boolean;

  /** Language for the app and for messages Mella sends. */
  @IsOptional() @IsIn(SUPPORTED_LANGUAGES, { message: 'Choose a supported language.' }) preferredLanguage?: Language;

  /** Ignored: Telegram is linked only through the Mini App (signed by Telegram). Accepted so older clients keep working. */
  @IsOptional() @IsString() @MaxLength(64) telegramUsername?: string;
}

export class ChangeEmailDto {
  @NormalizeEmail() @IsEmailAddress() newEmail: string;
  @IsString() @IsNotEmpty({ message: 'Enter your current password to confirm.' }) @MaxLength(128) currentPassword: string;
}

export class ChangePhoneDto {
  @NormalizePhone() @IsPhoneNumber() newPhone: string;
  @IsString() @IsNotEmpty({ message: 'Enter your current password to confirm.' }) @MaxLength(128) currentPassword: string;
}

export class ChangePasswordDto {
  @IsString() @IsNotEmpty({ message: 'Enter your current password.' }) @MaxLength(128) currentPassword: string;
  @IsStrongPassword() newPassword: string;
  @MatchesField('newPassword') confirmPassword: string;
}
