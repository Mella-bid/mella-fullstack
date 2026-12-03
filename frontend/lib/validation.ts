import { z } from 'zod';

/** Mirrors the API rules so people get instant feedback; the API is still the source of truth. */
const PHONE_RE = /^\+[1-9]\d{7,14}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizePhone(value: string): string {
  let v = value.trim().replace(/[\s\-().]/g, '');
  if (v.startsWith('00')) v = `+${v.slice(2)}`;
  if (/^0[79]\d{8}$/.test(v)) return `+251${v.slice(1)}`;
  if (/^251[79]\d{8}$/.test(v)) return `+${v}`;
  return v;
}
export const normalizeTelegram = (v: string) =>
  v.trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '').toLowerCase();

const fullName = z.string().trim().min(2, 'Enter your full name.').max(80, 'Keep your name under 80 characters.');
const email = z.string().trim().min(1, 'Enter your email address.').refine((v) => EMAIL_RE.test(v), 'Enter a valid email address.');
const phone = z.string().trim().min(1, 'Enter your phone number.')
  .refine((v) => PHONE_RE.test(normalizePhone(v)), 'Enter a valid phone number, for example 0912 345 678.');
export const passwordRule = z.string().min(10, 'Use at least 10 characters.').max(128, 'Use 128 characters or fewer.')
  .refine((v) => /[A-Za-z]/.test(v), 'Include at least one letter.')
  .refine((v) => /\d/.test(v), 'Include at least one number.');

export const registerSchema = z.object({
  fullName,
  email,
  phone,
  password: passwordRule,
  confirmPassword: z.string().min(1, 'Confirm your password.'),
  acceptTerms: z.boolean().refine((v) => v === true, 'You need to accept the terms to create an account.'),
}).refine((d) => d.password === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' });

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your email, phone number or Telegram username.'),
  password: z.string().min(1, 'Enter your password.'),
  rememberMe: z.boolean(),
});

export const profileSchema = z.object({ fullName });

export const emailChangeSchema = z.object({
  newEmail: email,
  currentPassword: z.string().min(1, 'Enter your current password to confirm.'),
});

export const phoneChangeSchema = z.object({
  newPhone: phone,
  currentPassword: z.string().min(1, 'Enter your current password to confirm.'),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: passwordRule,
  confirmPassword: z.string().min(1, 'Confirm your new password.'),
}).refine((d) => d.newPassword === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' })
  .refine((d) => d.newPassword !== d.currentPassword, { path: ['newPassword'], message: 'Choose a password different from the current one.' });

export const forgotSchema = z.object({ identifier: z.string().trim().min(1, 'Enter your email or phone number.') });

export const resetSchema = z.object({
  code: z.string().trim().regex(/^[0-9]{6}$/, 'Enter the 6-digit code.'),
  newPassword: passwordRule,
  confirmPassword: z.string().min(1, 'Confirm your new password.'),
}).refine((d) => d.newPassword === d.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' });

export type ForgotValues = z.infer<typeof forgotSchema>;
export type ResetValues = z.infer<typeof resetSchema>;
export type RegisterValues = z.infer<typeof registerSchema>;
export type LoginValues = z.infer<typeof loginSchema>;
export type ProfileValues = z.infer<typeof profileSchema>;
export type EmailChangeValues = z.infer<typeof emailChangeSchema>;
export type PhoneChangeValues = z.infer<typeof phoneChangeSchema>;
export type PasswordChangeValues = z.infer<typeof passwordChangeSchema>;

/** 0–4 strength hint shown next to the password field. */
export function passwordStrength(pw: string): { score: number; label: string } {
  let score = 0;
  if (pw.length >= 10) score++;
  if (pw.length >= 14) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  return { score, label: ['Too short', 'Weak', 'Okay', 'Good', 'Strong'][pw.length === 0 ? 0 : Math.max(1, score)] };
}
