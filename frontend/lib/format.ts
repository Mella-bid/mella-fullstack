/** Money and status formatting shared by the customer and admin interfaces. */

export function etb(v: string | number | null | undefined, empty = '—') {
  if (v === null || v === undefined || v === '') return empty;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return empty;
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n)} ETB`;
}

export const humanize = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

export type Tone = 'neutral' | 'blue' | 'leaf' | 'coral' | 'marigold';

const STATUS: Record<string, { label: string; tone: Tone }> = {
  // auctions
  DRAFT: { label: 'Draft', tone: 'neutral' },
  PUBLISHED: { label: 'Registration open', tone: 'blue' },
  LIVE: { label: 'Live', tone: 'leaf' },
  PAUSED: { label: 'Paused', tone: 'marigold' },
  CLOSED: { label: 'Closed · awaiting results', tone: 'marigold' },
  COMPLETED: { label: 'Completed', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled', tone: 'coral' },
  MISSED_GOAL: { label: 'Registration closed', tone: 'neutral' },
  WON: { label: 'Won', tone: 'leaf' }, // a registration whose bid won (see registrationBadgeStatus) // PUBLISHED but past its closing time (see auctionBadgeStatus)
  // registrations
  PENDING_PAYMENT: { label: 'Awaiting payment', tone: 'marigold' },
  PAYMENT_VERIFIED: { label: 'Fee verified · eligibility review', tone: 'blue' },
  APPROVED: { label: 'Approved', tone: 'leaf' },
  REJECTED: { label: 'Rejected', tone: 'coral' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'neutral' },
  REFUNDED: { label: 'Refunded', tone: 'neutral' },
  // payments
  AWAITING_PAYMENT: { label: 'Not paid yet', tone: 'neutral' },
  EXPIRED: { label: 'Not completed', tone: 'neutral' },
  PENDING_VERIFICATION: { label: 'Pending verification', tone: 'marigold' },
  UNDER_REVIEW: { label: 'Under review', tone: 'blue' },
  INFO_REQUIRED: { label: 'Information required', tone: 'coral' },
  // refunds
  REQUESTED: { label: 'Requested', tone: 'marigold' },
  PROCESSING: { label: 'Processing', tone: 'blue' },
  // tasks / approvals / disputes
  OPEN: { label: 'Open', tone: 'blue' },
  IN_PROGRESS: { label: 'In progress', tone: 'blue' },
  BLOCKED: { label: 'Blocked', tone: 'coral' },
  DONE: { label: 'Done', tone: 'leaf' },
  PENDING: { label: 'Pending', tone: 'marigold' },
  RESOLVED: { label: 'Resolved', tone: 'leaf' },
  DISMISSED: { label: 'Dismissed', tone: 'neutral' },
  ACTIVE: { label: 'Active', tone: 'leaf' },
  SUSPENDED: { label: 'Suspended', tone: 'coral' },
  DEACTIVATED: { label: 'Deactivated', tone: 'neutral' },
};

/** Statuses that read differently per context. */
const CONTEXT: Record<string, Record<string, { label: string; tone: Tone }>> = {
  payment: { APPROVED: { label: 'Verified', tone: 'leaf' } },
  refund: { APPROVED: { label: 'Approved · awaiting transfer', tone: 'blue' }, COMPLETED: { label: 'Completed', tone: 'leaf' } },
  approval: { APPROVED: { label: 'Approved', tone: 'leaf' }, CANCELLED: { label: 'Withdrawn', tone: 'neutral' } },
  task: { CANCELLED: { label: 'Cancelled', tone: 'neutral' } },
};

/** Badge status for a public lot: a PUBLISHED lot past its closing time never opened and takes no more registrations. */
export function auctionBadgeStatus(a: { status: string; endsAt: string }, now = Date.now()) {
  return a.status === 'PUBLISHED' && new Date(a.endsAt).getTime() <= now ? 'MISSED_GOAL' : a.status;
}

/** Badge status for a customer's own registration: once the auction is over, say how it ended rather than "Approved". */
export function registrationBadgeStatus(r: { status: string; outcome?: string | null; auction: { status: string } }) {
  if (r.outcome === 'WON') return 'WON';
  if (r.auction.status === 'CANCELLED') return 'CANCELLED';
  if (r.auction.status === 'COMPLETED') return 'COMPLETED';
  return r.status;
}

export function statusInfo(status: string, context?: keyof typeof CONTEXT) {
  return (context && CONTEXT[context]?.[status]) || STATUS[status] || { label: humanize(status), tone: 'neutral' as Tone };
}

export const CONDITIONS: Record<string, string> = { NEW: 'New', LIKE_NEW: 'Like new', USED_GOOD: 'Used · good', USED_FAIR: 'Used · fair', FOR_PARTS: 'For parts' };
export const PRIORITY_TONE: Record<string, Tone> = { LOW: 'neutral', MEDIUM: 'blue', HIGH: 'marigold', URGENT: 'coral' };
export const CATEGORY_LABEL: Record<string, string> = { REGISTRATION_FEE: 'Registration fee', AUCTION_PAYMENT: 'Auction payment', OTHER: 'Other' };
export const LEVEL_LABEL: Record<string, string> = { SUPER_ADMIN: 'Super admin', ADMIN: 'Admin', STAFF: 'Staff', CUSTOMER: 'Customer' };

/** "in 3 hours" / "2 days ago" for auction timing. */
export function relative(iso: string, now = Date.now()) {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const units: [number, string][] = [[86_400_000, 'day'], [3_600_000, 'hour'], [60_000, 'minute']];
  for (const [ms, name] of units) {
    if (abs >= ms) {
      const n = Math.round(abs / ms);
      return diff > 0 ? `in ${n} ${name}${n === 1 ? '' : 's'}` : `${n} ${name}${n === 1 ? '' : 's'} ago`;
    }
  }
  return diff > 0 ? 'in under a minute' : 'just now';
}

/** Value for <input type="datetime-local"> from an ISO string (local time). */
export function toLocalInput(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : undefined);
