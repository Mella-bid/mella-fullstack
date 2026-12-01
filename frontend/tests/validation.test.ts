import { describe, expect, it } from 'vitest';
import {
  loginSchema, normalizePhone, normalizeTelegram, passwordChangeSchema, passwordStrength, registerSchema,
} from '@/lib/validation';

const valid = {
  fullName: 'Muluken Bekele', email: 'muluken@example.com', phone: '0912 345 678', telegramUsername: '@muluken_b',
  password: 'correct-horse-9', confirmPassword: 'correct-horse-9', acceptTerms: true,
};
const issues = (r: { success: boolean; error?: { issues: { path: (string | number)[]; message: string }[] } }) =>
  Object.fromEntries((r.error?.issues ?? []).map((i) => [i.path.join('.'), i.message]));

describe('normalizePhone', () => {
  it.each([
    ['0912 345 678', '+251912345678'], ['0712345678', '+251712345678'], ['251912345678', '+251912345678'],
    ['+251 91 234 5678', '+251912345678'], ['00251912345678', '+251912345678'],
  ])('%s -> %s', (input, out) => expect(normalizePhone(input)).toBe(out));
});

describe('normalizeTelegram', () => {
  it('strips @ and t.me links and lowercases', () => {
    expect(normalizeTelegram('@Muluken_B')).toBe('muluken_b');
    expect(normalizeTelegram('https://t.me/Muluken_B')).toBe('muluken_b');
  });
});

describe('registerSchema', () => {
  it('accepts a valid registration (telegram optional)', () => {
    expect(registerSchema.safeParse(valid).success).toBe(true);
    expect(registerSchema.safeParse({ ...valid, telegramUsername: '' }).success).toBe(true);
  });
  it('rejects bad email, phone and short names', () => {
    const e = issues(registerSchema.safeParse({ ...valid, email: 'nope', phone: '123', fullName: 'A' }));
    expect(e.email).toBe('validation.emailInvalid');
    expect(e.phone).toBe('validation.phoneInvalid');
    expect(e.fullName).toMatch(/^validation.fullName/);
  });
  it('enforces password rules', () => {
    expect(issues(registerSchema.safeParse({ ...valid, password: 'short1', confirmPassword: 'short1' })).password).toBe('validation.passwordMin');
    expect(issues(registerSchema.safeParse({ ...valid, password: 'onlyletterspassword', confirmPassword: 'onlyletterspassword' })).password).toBe('validation.passwordNumber');
    expect(issues(registerSchema.safeParse({ ...valid, password: '12345678901234', confirmPassword: '12345678901234' })).password).toBe('validation.passwordLetter');
  });
  it('requires matching passwords and accepted terms', () => {
    const e = issues(registerSchema.safeParse({ ...valid, confirmPassword: 'different-pass-1', acceptTerms: false }));
    expect(e.confirmPassword).toBe('validation.passwordsMismatch');
    expect(e.acceptTerms).toBe('validation.acceptTerms');
  });
  it('rejects malformed telegram usernames', () => {
    expect(issues(registerSchema.safeParse({ ...valid, telegramUsername: 'ab' })).telegramUsername).toBeTruthy();
  });
});

describe('loginSchema', () => {
  it('requires identifier and password', () => {
    const e = issues(loginSchema.safeParse({ identifier: ' ', password: '', rememberMe: false }));
    expect(e.identifier).toBeTruthy();
    expect(e.password).toBeTruthy();
  });
});

describe('passwordChangeSchema', () => {
  it('rejects reusing the current password', () => {
    const e = issues(passwordChangeSchema.safeParse({ currentPassword: 'same-pass-123', newPassword: 'same-pass-123', confirmPassword: 'same-pass-123' }));
    expect(e.newPassword).toBe('validation.passwordSameAsCurrent');
  });
});

describe('passwordStrength', () => {
  it('grows with length and variety', () => {
    expect(passwordStrength('').level).toBe(0);
    expect(passwordStrength('Abcdefghij1!xyz').score).toBe(4);
  });
});
