export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

export const formatEtb = (n: number) => `${new Intl.NumberFormat('en-US').format(n)} ETB`;

/** Staff-facing dates, always in Addis Ababa time: "13 Dec 2026, 3:00 PM". */
export function formatDate(iso: string, withTime = false): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Addis_Ababa',
    ...(withTime ? { hour: 'numeric', minute: '2-digit', hour12: true } : {}),
  }).format(d).replace(/\b(am|pm)\b/, (s) => s.toUpperCase());
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'Just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? '' : 's'} ago`;
  return formatDate(iso);
}

/** Only allow same-site, in-app redirect targets (prevents open redirects via ?next=). */
export function safeNext(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return fallback;
  // Public pages may carry a language prefix (/am/auctions/…).
  const path = next.replace(/^\/am(?=\/)/, '');
  if (path.startsWith('/dashboard') || path.startsWith('/admin')) return path; // these areas have no language prefix
  return path.startsWith('/auctions') ? next : fallback;
}

export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? 'support@mellabids.com';
/** False until a real support address is configured (NEXT_PUBLIC_SUPPORT_EMAIL): placeholders are never advertised. */
export const HAS_SUPPORT_EMAIL = !/\.example$|\.test$|\.invalid$/i.test(SUPPORT_EMAIL);
