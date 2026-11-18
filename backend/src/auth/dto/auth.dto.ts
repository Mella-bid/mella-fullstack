import { Equals, IsBoolean, IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import {
  IsEmailAddress, IsPhoneNumber, IsStrongPassword, IsTelegramUsername,
  MatchesField, NormalizeEmail, NormalizePhone, NormalizeTelegram, TrimString,
} from '../../common/validators';

export class RegisterDto {
  @TrimString() @IsString() @Length(2, 80, { message: 'Enter your full name (2–80 characters).' })
  @Matches(/^[^<>{}\\[\]\x00-\x1f]+$/, { message: 'Your name contains characters that are not allowed.' })
  fullName: string;

  @NormalizeEmail() @IsEmailAddress() email: string;
  @NormalizePhone() @IsPhoneNumber() phone: string;
  @IsOptional() @NormalizeTelegram() @IsTelegramUsername() telegramUsername?: string;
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
