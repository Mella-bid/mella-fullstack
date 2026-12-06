/**
 * The public marketplace: which auctions to list and how. Shared by the server (first page, rendered
 * with the HTML) and the browser (filters, load more), and kept in the address bar so a view can be
 * shared or reloaded. Pure functions, so they are easy to test.
 */
import type { Money, PublicAuction } from '@/types/admin';

// Phases, sorts, prices and clocks are named by key; their text is in messages/*.json under "market".
export const MARKET_PHASES = ['active', 'live', 'upcoming', 'ended'] as const;
export type MarketPhase = (typeof MARKET_PHASES)[number];

export const MARKET_SORTS = ['recommended', 'ending_soon', 'newest', 'price_low', 'price_high', 'most_bids'] as const;
export type MarketSort = (typeof MARKET_SORTS)[number];

export const MARKET_PAGE_SIZE = 12;

export interface MarketQuery { phase: MarketPhase; sort: MarketSort; q: string; category: string }
export const DEFAULT_MARKET_QUERY: MarketQuery = { phase: 'active', sort: 'recommended', q: '', category: '' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isPhase = (v: unknown): v is MarketPhase => (MARKET_PHASES as readonly unknown[]).includes(v);
const isSort = (v: unknown): v is MarketSort => (MARKET_SORTS as readonly unknown[]).includes(v);

type Params = URLSearchParams | Record<string, string | string[] | undefined>;
const read = (p: Params, k: string) => {
  const v = p instanceof URLSearchParams ? p.get(k) : p[k];
  return (Array.isArray(v) ? v[0] : v) ?? '';
};

/** Reads a marketplace view from the address bar; anything unknown falls back to the default. */
export function parseMarketQuery(p: Params): MarketQuery {
  const phase = read(p, 'phase');
  const sort = read(p, 'sort');
  const category = read(p, 'category');
  return {
    phase: isPhase(phase) ? phase : DEFAULT_MARKET_QUERY.phase,
    sort: isSort(sort) ? sort : DEFAULT_MARKET_QUERY.sort,
    q: read(p, 'q').trim().slice(0, 120),
    category: UUID.test(category) ? category : '',
  };
}

/** The address-bar form of a view: only what differs from the default, so plain links stay plain. */
export function marketSearchParams(m: MarketQuery): URLSearchParams {
  const out = new URLSearchParams();
  if (m.q) out.set('q', m.q);
  if (m.category) out.set('category', m.category);
  if (m.phase !== DEFAULT_MARKET_QUERY.phase) out.set('phase', m.phase);
  if (m.sort !== DEFAULT_MARKET_QUERY.sort) out.set('sort', m.sort);
  return out;
}

/** The API query for one page of a view. */
export function marketApiQuery(m: MarketQuery, page: number, limit = MARKET_PAGE_SIZE) {
  return { phase: m.phase, sort: m.sort, q: m.q || undefined, categoryId: m.category || undefined, page, limit };
}

/** The price a card leads with, and what it means. */
export function priceOf(a: Pick<PublicAuction, 'status' | 'currentBidAmount' | 'startingBid' | 'winningAmount'>): { label: 'sold' | 'final' | 'current' | 'starting'; amount: Money } {
  if (a.status === 'COMPLETED' && a.winningAmount) return { label: 'sold', amount: a.winningAmount };
  if (a.status === 'CLOSED' && a.currentBidAmount) return { label: 'final', amount: a.currentBidAmount };
  if (a.currentBidAmount) return { label: 'current', amount: a.currentBidAmount };
  return { label: 'starting', amount: a.startingBid };
}

export type AuctionClock =
  | { label: 'ends' | 'opens'; to: string }
  /** Past its opening time, waiting for `needed` more registrations (0: opening any moment). */
  | { label: 'waiting'; needed: number };

/**
 * What a card shows about time: a countdown to closing while live, to opening before that, nothing
 * once finished. When the opening time has passed but bidding has not opened, it is waiting for the
 * registration goal: then it says how many more registrations are needed instead of a clock stuck at zero.
 */
export function countdownOf(a: Pick<PublicAuction, 'status' | 'startsAt' | 'endsAt'> & Partial<Pick<PublicAuction, 'confirmedRegistrations' | 'registrationGoal'>>, now = Date.now()): AuctionClock | null {
  if (a.status === 'LIVE') return { label: 'ends', to: a.endsAt };
  // Its closing time passed before the goal was met: bidding will never open, so no clock at all.
  if (a.status !== 'PUBLISHED' || new Date(a.endsAt).getTime() <= now) return null;
  if (new Date(a.startsAt).getTime() > now) return { label: 'opens', to: a.startsAt };
  return { label: 'waiting', needed: Math.max(0, (a.registrationGoal ?? 0) - (a.confirmedRegistrations ?? 0)) };
}

/**
 * Lots for the banner: live ones first (closing soonest), then the next to open. Only lots with a photo,
 * because the banner is built around it. Empty when nothing qualifies: the banner then shows Mella itself.
 */
export function bannerLots(live: PublicAuction[], upcoming: PublicAuction[], max = 5): PublicAuction[] {
  const byTime = (k: 'endsAt' | 'startsAt') => (x: PublicAuction, y: PublicAuction) => new Date(x[k]).getTime() - new Date(y[k]).getTime();
  return [...live.filter((a) => a.coverImageUrl).sort(byTime('endsAt')), ...upcoming.filter((a) => a.coverImageUrl).sort(byTime('startsAt'))].slice(0, max);
}
