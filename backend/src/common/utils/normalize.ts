/** Canonical forms used for storage AND lookup so duplicates cannot slip in. */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PHONE_RE = /^\+[1-9]\d{7,14}$/;
export const TELEGRAM_RE = /^[a-z][a-z0-9_]{4,31}$/;

export const normalizeEmail = (v: string) => v.trim().toLowerCase();

/**
 * Accepts "+251 91 234 5678", "0912345678", "251912345678", "00251912345678".
 * Ethiopian local numbers (09… / 07…) are expanded to +251.
 */
export function normalizePhone(value: string): string {
  let v = value.trim().replace(/[\s\-().]/g, '');
  if (v.startsWith('00')) v = `+${v.slice(2)}`;
  if (/^0[79]\d{8}$/.test(v)) return `+251${v.slice(1)}`;
  if (/^251[79]\d{8}$/.test(v)) return `+${v}`;
  return v;
}

export const normalizeTelegram = (v: string) =>
  v.trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '').toLowerCase();

export type IdentifierKind = 'email' | 'phone' | 'telegram';

export function classifyIdentifier(raw: string): { kind: IdentifierKind; value: string } {
  const value = raw.trim();
  if (value.startsWith('@')) return { kind: 'telegram', value: normalizeTelegram(value) };
  if (value.includes('@')) return { kind: 'email', value: normalizeEmail(value) };
  if (/^\+?[\d\s\-().]{7,}$/.test(value)) return { kind: 'phone', value: normalizePhone(value) };
  return { kind: 'telegram', value: normalizeTelegram(value) };
}
