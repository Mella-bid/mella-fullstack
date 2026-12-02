/**
 * The public marketplace: which auctions to list and how. Shared by the server (first page, rendered
 * with the HTML) and the browser (filters, load more), and kept in the address bar so a view can be
 * shared or reloaded. Pure functions, so they are easy to test.
 */
import type { Money, PublicAuction } from '@/types/admin';

export const MARKET_PHASES = [
  { value: 'active', label: 'All open' },
  { value: 'live', label: 'Live now' },
  { value: 'upcoming', label: 'Opening soon' },
  { value: 'ended', label: 'Ended' },
] as const;
export type MarketPhase = (typeof MARKET_PHASES)[number]['value'];

export const MARKET_SORTS = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'ending_soon', label: 'Ending soonest' },
  { value: 'newest', label: 'Newest' },
  { value: 'price_low', label: 'Price: low to high' },
  { value: 'price_high', label: 'Price: high to low' },
  { value: 'most_bids', label: 'Most bids' },
] as const;
export type MarketSort = (typeof MARKET_SORTS)[number]['value'];

export const MARKET_PAGE_SIZE = 12;

export interface MarketQuery { phase: MarketPhase; sort: MarketSort; q: string; category: string }
export const DEFAULT_MARKET_QUERY: MarketQuery = { phase: 'active', sort: 'recommended', q: '', category: '' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isPhase = (v: unknown): v is MarketPhase => MARKET_PHASES.some((p) => p.value === v);
const isSort = (v: unknown): v is MarketSort => MARKET_SORTS.some((s) => s.value === v);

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
export function priceOf(a: Pick<PublicAuction, 'status' | 'currentBidAmount' | 'startingBid' | 'winningAmount'>): { label: string; amount: Money } {
  if (a.status === 'COMPLETED' && a.winningAmount) return { label: 'Sold for', amount: a.winningAmount };
  if (a.status === 'CLOSED' && a.currentBidAmount) return { label: 'Final bid', amount: a.currentBidAmount };
  if (a.currentBidAmount) return { label: 'Current bid', amount: a.currentBidAmount };
  return { label: 'Starting bid', amount: a.startingBid };
}

/**
 * The countdown a card shows: to closing while live, to opening before that, none once finished.
 * None either when the opening time has passed but bidding has not opened (it waits for the
 * registration goal): a countdown stuck at zero would be misleading.
 */
export function countdownOf(a: Pick<PublicAuction, 'status' | 'startsAt' | 'endsAt'>, now = Date.now()): { label: string; to: string } | null {
  if (a.status === 'LIVE') return { label: 'Ends in', to: a.endsAt };
  if (a.status === 'PUBLISHED' && new Date(a.startsAt).getTime() > now) return { label: 'Opens in', to: a.startsAt };
  return null;
}

/**
 * Lots for the banner: live ones first (closing soonest), then the next to open. Only lots with a photo,
 * because the banner is built around it. Empty when nothing qualifies: the banner then shows Mella itself.
 */
export function bannerLots(live: PublicAuction[], upcoming: PublicAuction[], max = 5): PublicAuction[] {
  const byTime = (k: 'endsAt' | 'startsAt') => (x: PublicAuction, y: PublicAuction) => new Date(x[k]).getTime() - new Date(y[k]).getTime();
  return [...live.filter((a) => a.coverImageUrl).sort(byTime('endsAt')), ...upcoming.filter((a) => a.coverImageUrl).sort(byTime('startsAt'))].slice(0, max);
}
