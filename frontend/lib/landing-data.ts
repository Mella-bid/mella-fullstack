// Server-only: imported by server components; uses the internal API URL, never shipped to the browser.
import type { Category, PublicAuction } from '@/types/admin';

const BACKEND = (process.env.MELLA_BACKEND_URL ?? 'http://127.0.0.1:4000').replace(/\/$/, '');

/** Public, read-only API call for server rendering. Cached briefly; never throws (the page degrades to empty states). */
async function get<T>(path: string, fallback: T, lang: string): Promise<T> {
  try {
    // The language header gives translated titles; it is part of the cache key, so each language is cached separately.
    const res = await fetch(`${BACKEND}/api/v1${path}`, { headers: { 'X-Mella-Lang': lang }, next: { revalidate: 30 }, signal: AbortSignal.timeout(4000) });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

export interface LandingData {
  live: PublicAuction[];
  upcoming: PublicAuction[];
  ended: PublicAuction[];
  categories: (Category & { cover: string | null })[];
  liveTotal: number;
  upcomingTotal: number;
}

export async function landingData(lang = 'en'): Promise<LandingData> {
  type P = { items: PublicAuction[]; total: number };
  const empty: P = { items: [], total: 0 };
  const [live, upcoming, ended, categories] = await Promise.all([
    get<P>('/auctions?phase=live&limit=6', empty, lang),
    get<P>('/auctions?phase=upcoming&limit=8', empty, lang),
    get<P>('/auctions?phase=ended&limit=4', empty, lang),
    get<Category[]>('/auctions/categories', [], lang),
  ]);
  // A category's picture is the cover photo of one of its current lots.
  const lots = [...live.items, ...upcoming.items, ...ended.items];
  const withCover = categories.map((c) => ({ ...c, cover: lots.find((a) => a.category?.id === c.id && a.coverImageUrl)?.coverImageUrl ?? null }));
  return { live: live.items, upcoming: upcoming.items, ended: ended.items, categories: withCover, liveTotal: live.total, upcomingTotal: upcoming.total };
}
