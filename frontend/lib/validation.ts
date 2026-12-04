import { z } from 'zod';

/**
 * Mirrors the API rules so people get instant feedback; the API is still the source of truth.
 * Messages are translation keys ("validation.…"): form fields translate them when they render.
 */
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

const fullName = z.string().trim().min(2, 'validation.fullNameRequired').max(80, 'validation.fullNameTooLong');
const email = z.string().trim().min(1, 'validation.emailRequired').refine((v) => EMAIL_RE.test(v), 'validation.emailInvalid');
const phone = z.string().trim().min(1, 'validation.phoneRequired')
  .refine((v) => PHONE_RE.test(normalizePhone(v)), 'validation.phoneInvalid');
export const passwordRule = z.string().min(10, 'validation.passwordMin').max(128, 'validation.passwordMax')
  .refine((v) => /[A-Za-z]/.test(v), 'validation.passwordLetter')
  .refine((v) => /\d/.test(v), 'validation.passwordNumber');

export const registerSchema = z.object({
  fullName,
  email,
  phone,
  password: passwordRule,
  confirmPassword: z.string().min(1, 'validation.confirmPassword'),
  acceptTerms: z.boolean().refine((v) => v === true, 'validation.acceptTerms'),
}).refine((d) => d.password === d.confirmPassword, { path: ['confirmPassword'], message: 'validation.passwordsMismatch' });

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'validation.identifierRequired'),
  password: z.string().min(1, 'validation.passwordRequired'),
  rememberMe: z.boolean(),
});

export const profileSchema = z.object({ fullName });

export const emailChangeSchema = z.object({
  newEmail: email,
  currentPassword: z.string().min(1, 'validation.currentPasswordConfirm'),
});

export const phoneChangeSchema = z.object({
  newPhone: phone,
  currentPassword: z.string().min(1, 'validation.currentPasswordConfirm'),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'validation.currentPasswordRequired'),
  newPassword: passwordRule,
  confirmPassword: z.string().min(1, 'validation.confirmNewPassword'),
}).refine((d) => d.newPassword === d.confirmPassword, { path: ['confirmPassword'], message: 'validation.passwordsMismatch' })
  .refine((d) => d.newPassword !== d.currentPassword, { path: ['newPassword'], message: 'validation.passwordSameAsCurrent' });

export const forgotSchema = z.object({ identifier: z.string().trim().min(1, 'validation.identifierRequired') });

export const resetSchema = z.object({
  code: z.string().trim().regex(/^[0-9]{6}$/, 'validation.codeFormat'),
  newPassword: passwordRule,
  confirmPassword: z.string().min(1, 'validation.confirmNewPassword'),
}).refine((d) => d.newPassword === d.confirmPassword, { path: ['confirmPassword'], message: 'validation.passwordsMismatch' });

export type ForgotValues = z.infer<typeof forgotSchema>;
export type ResetValues = z.infer<typeof resetSchema>;
export type RegisterValues = z.infer<typeof registerSchema>;
export type LoginValues = z.infer<typeof loginSchema>;
export type ProfileValues = z.infer<typeof profileSchema>;
export type EmailChangeValues = z.infer<typeof emailChangeSchema>;
export type PhoneChangeValues = z.infer<typeof phoneChangeSchema>;
export type PasswordChangeValues = z.infer<typeof passwordChangeSchema>;

/** 0–4 strength hint shown next to the password field. */
export function passwordStrength(pw: string): { score: number; level: 0 | 1 | 2 | 3 | 4 } {
  let score = 0;
  if (pw.length >= 10) score++;
  if (pw.length >= 14) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  return { score, level: (pw.length === 0 ? 0 : Math.max(1, score)) as 0 | 1 | 2 | 3 | 4 };
}
