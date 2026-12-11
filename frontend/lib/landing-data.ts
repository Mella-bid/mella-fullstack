// Server-only: imported by server components; uses the internal API URL, never shipped to the browser.
import type { Page } from '@/types';
import type { Category, PublicAuction } from '@/types/admin';
import { bannerLots, marketApiQuery, type MarketQuery } from './marketplace';

const BACKEND = (process.env.MELLA_BACKEND_URL ?? 'http://127.0.0.1:4000').replace(/\/$/, '');

/** Public, read-only API call for server rendering. Cached briefly; never throws (the page degrades to empty states). */
async function get<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(`${BACKEND}/api/v1${path}`, { next: { revalidate: 5 }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

const toQuery = (q: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString();

type P = Page<PublicAuction>;
const EMPTY: P = { items: [], total: 0, page: 1, limit: 0 };

export interface MarketplaceData { first: P; categories: Category[] }

/** The first page of a marketplace view, rendered with the HTML so it appears at once. */
export async function marketplaceData(query: MarketQuery): Promise<MarketplaceData> {
  const [first, categories] = await Promise.all([
    get<P>(`/auctions?${toQuery(marketApiQuery(query, 1))}`, EMPTY),
    get<Category[]>('/auctions/categories', []),
  ]);
  return { first, categories };
}

export interface LandingData extends MarketplaceData { banner: PublicAuction[]; liveTotal: number; openTotal: number; wins: PublicAuction[] }

/** Home page: banner lots and counts, plus the marketplace's first page. */
export async function landingData(query: MarketQuery): Promise<LandingData> {
  const [live, upcoming, ended, market] = await Promise.all([
    get<P>('/auctions?phase=live&sort=ending_soon&limit=5', EMPTY),
    get<P>('/auctions?phase=upcoming&sort=ending_soon&limit=5', EMPTY),
    get<P>('/auctions?phase=ended&sort=newest&limit=24', EMPTY),
    marketplaceData(query),
  ]);
  // Proof that people really win: finished auctions that sold, newest first.
  const wins = ended.items.filter((a) => a.status === 'COMPLETED' && a.winningAmount !== null).slice(0, 10);
  return { ...market, banner: bannerLots(live.items, upcoming.items), liveTotal: live.total, openTotal: upcoming.total, wins };
}
