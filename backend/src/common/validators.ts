import { registerDecorator, ValidationArguments, ValidationOptions } from 'class-validator';
import { Transform } from 'class-transformer';
import { EMAIL_RE, PHONE_RE, TELEGRAM_RE, normalizeEmail, normalizePhone, normalizeTelegram } from './utils/normalize';

/** Languages the product is offered in. Keep in step with the frontend's i18n/routing.ts. */
export const SUPPORTED_LANGUAGES = ['en', 'am'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];
/** A saved language, or English. */
export const toLanguage = (v: unknown): Language => ((SUPPORTED_LANGUAGES as readonly unknown[]).includes(v) ? (v as Language) : 'en');

export const TrimString = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
export const NormalizeEmail = () => Transform(({ value }) => (typeof value === 'string' ? normalizeEmail(value) : value));
export const NormalizePhone = () => Transform(({ value }) => (typeof value === 'string' ? normalizePhone(value) : value));
/** Empty string / null → undefined so the field is simply "not provided". */
export const NormalizeTelegram = () =>
  Transform(({ value }) => (typeof value === 'string' && value.trim() !== '' ? normalizeTelegram(value) : undefined));

function custom(name: string, validate: (v: unknown, a: ValidationArguments) => boolean, defaultMessage: string) {
  return (options?: ValidationOptions) => (object: object, propertyName: string) =>
    registerDecorator({
      name,
      target: object.constructor,
      propertyName,
      options: { message: defaultMessage, ...options },
      validator: { validate: (v: unknown, a?: ValidationArguments) => validate(v, a as ValidationArguments) },
    });
}

export const IsEmailAddress = custom('isEmailAddress', (v) => typeof v === 'string' && v.length <= 254 && EMAIL_RE.test(v), 'Enter a valid email address.');
export const IsPhoneNumber = custom('isPhoneNumber', (v) => typeof v === 'string' && PHONE_RE.test(v), 'Enter a valid phone number, for example 0912 345 678 or +251912345678.');
export const IsTelegramUsername = custom('isTelegramUsername', (v) => typeof v === 'string' && TELEGRAM_RE.test(v), 'Telegram usernames are 5–32 characters: letters, numbers and underscores.');
export const IsStrongPassword = custom(
  'isStrongPassword',
  (v) => typeof v === 'string' && v.length >= 10 && v.length <= 128 && /[A-Za-z]/.test(v) && /\d/.test(v),
  'Use at least 10 characters, including a letter and a number.',
);
export const MatchesField = (other: string, message = 'Passwords do not match.') =>
  custom('matchesField', (v, a) => v === (a.object as any)[other], message)();
