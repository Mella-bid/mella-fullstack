import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bannerLots, countdownOf, DEFAULT_MARKET_QUERY, marketApiQuery, marketSearchParams, parseMarketQuery, priceOf,
} from '@/lib/marketplace';
import type { PublicAuction } from '@/types/admin';

const list = vi.fn();
vi.mock('@/services/auctions', () => ({ auctionsService: { list: (...a: unknown[]) => list(...a) } }));

import { Marketplace } from '@/components/marketplace/marketplace';

const CAT = '3f2b8c1e-9a4d-4e6b-8c2a-1d5e7f9a0b3c';
let n = 0;
const lot = (over: Partial<PublicAuction> = {}): PublicAuction => ({
  id: `a${++n}`, title: `Lot ${n}`, summary: 'A lot', status: 'PUBLISHED', condition: 'USED_GOOD', location: null, category: null,
  startingBid: '1000', minIncrement: '100', registrationFee: '100', registrationGoal: 1, registrationClosesAt: null,
  startsAt: new Date(Date.now() + 3_600_000).toISOString(), endsAt: new Date(Date.now() + 7_200_000).toISOString(),
  currentBidAmount: null, bidCount: 0, confirmedRegistrations: 0, winningAmount: null, coverImageUrl: '/img.jpg', ...over,
});

describe('marketplace helpers', () => {
  it('reads a view from the address bar and ignores anything unknown or unsafe', () => {
    expect(parseMarketQuery(new URLSearchParams(`q= phone &category=${CAT}&phase=live&sort=price_low`))).toEqual({ q: 'phone', category: CAT, phase: 'live', sort: 'price_low' });
    expect(parseMarketQuery({ phase: 'deleted', sort: 'cheapest', category: "x' OR 1=1" })).toEqual(DEFAULT_MARKET_QUERY);
    expect(parseMarketQuery({ q: ['first', 'second'] }).q).toBe('first');
  });

  it('writes only what differs from the default, and builds the API query', () => {
    expect(marketSearchParams(DEFAULT_MARKET_QUERY).toString()).toBe('');
    expect(marketSearchParams({ ...DEFAULT_MARKET_QUERY, q: 'tv', sort: 'newest' }).toString()).toBe('q=tv&sort=newest');
    expect(marketApiQuery({ ...DEFAULT_MARKET_QUERY, category: CAT }, 2)).toEqual({ phase: 'active', sort: 'recommended', q: undefined, categoryId: CAT, page: 2, limit: 12 });
  });

  it('leads each card with the right price and countdown', () => {
    expect(priceOf(lot())).toEqual({ label: 'starting', amount: '1000' });
    expect(priceOf(lot({ status: 'LIVE', currentBidAmount: '1500' }))).toEqual({ label: 'current', amount: '1500' });
    expect(priceOf(lot({ status: 'COMPLETED', currentBidAmount: '1500', winningAmount: '1500' }))).toEqual({ label: 'sold', amount: '1500' });
    const l = lot({ status: 'LIVE' });
    expect(countdownOf(l)).toEqual({ label: 'ends', to: l.endsAt });
    expect(countdownOf(lot({ status: 'COMPLETED' }))).toBeNull();
    // Past its opening time but still waiting for registrations: how many more, not a countdown stuck at zero.
    const past = new Date(Date.now() - 60_000).toISOString();
    expect(countdownOf(lot({ startsAt: past, registrationGoal: 5, confirmedRegistrations: 2 }))).toEqual({ label: 'waiting', needed: 3 });
    expect(countdownOf(lot({ startsAt: past, registrationGoal: 2, confirmedRegistrations: 2 }))).toEqual({ label: 'waiting', needed: 0 });
    expect(countdownOf(lot({ status: 'PAUSED' }))).toBeNull();
    // Closing time passed before the goal was met: it will never open.
    expect(countdownOf(lot({ startsAt: past, endsAt: past }))).toBeNull();
  });

  it('features live lots first, then the next to open, and only lots with a photo', () => {
    const soon = lot({ startsAt: new Date(Date.now() + 1000).toISOString() });
    const later = lot({ startsAt: new Date(Date.now() + 9000).toISOString() });
    const live = lot({ status: 'LIVE' });
    const noPhoto = lot({ status: 'LIVE', coverImageUrl: null });
    expect(bannerLots([noPhoto, live], [later, soon]).map((a) => a.id)).toEqual([live.id, soon.id, later.id]);
    expect(bannerLots([], [])).toEqual([]);
  });
});

describe('Marketplace', () => {
  beforeEach(() => { list.mockReset(); window.history.replaceState(null, '', '/'); });
  const page = (items: PublicAuction[], total = items.length) => ({ items, total, page: 1, limit: 12 });

  it('shows the server-rendered first page without fetching again', () => {
    render(<Marketplace initial={page([lot({ title: 'Samsung phone' })])} initialQuery={DEFAULT_MARKET_QUERY} categories={[]} />);
    expect(screen.getByRole('link', { name: /Samsung phone/ })).toHaveAttribute('href', expect.stringMatching(/^\/auctions\//));
    expect(screen.getByText('1 auction')).toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
  });

  it('refetches for status, category and sort, and keeps the view in the address bar', async () => {
    list.mockResolvedValue(page([lot({ title: 'Live TV', status: 'LIVE' })]));
    render(<Marketplace initial={page([lot()])} initialQuery={DEFAULT_MARKET_QUERY} categories={[{ id: CAT, name: 'Electronics' }]} />);

    await userEvent.click(screen.getByRole('radio', { name: /Live now/ }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'live', page: 1 })));
    await userEvent.click(screen.getByRole('button', { name: 'Electronics' }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ categoryId: CAT })));
    await userEvent.selectOptions(screen.getByLabelText('Sort auctions'), 'price_high');
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'price_high' })));

    expect(await screen.findByText('Live TV')).toBeInTheDocument();
    expect(window.location.search).toBe(`?category=${CAT}&phase=live&sort=price_high`);
  });

  it('searches after a short pause while typing', async () => {
    list.mockResolvedValue(page([]));
    render(<Marketplace initial={page([lot()])} initialQuery={DEFAULT_MARKET_QUERY} categories={[]} />);
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search auctions' }), 'macbook');
    await waitFor(() => expect(list).toHaveBeenCalledWith(expect.objectContaining({ q: 'macbook' })), { timeout: 2000 });
    expect(list).toHaveBeenCalledTimes(1); // one request for the whole word, not one per letter
    expect(await screen.findByText('Nothing matches “macbook”')).toBeInTheDocument();
  });

  it('loads more and appends without duplicates', async () => {
    const first = Array.from({ length: 12 }, () => lot());
    list.mockResolvedValue({ items: [first[11], lot({ title: 'Thirteenth lot' })], total: 13, page: 2, limit: 12 });
    render(<Marketplace initial={page(first, 13)} initialQuery={DEFAULT_MARKET_QUERY} categories={[]} />);
    expect(screen.getByText('Showing 12 of 13')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Load more auctions/ }));
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ page: 2 }));
    expect(await screen.findByText('Thirteenth lot')).toBeInTheDocument();
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(13);
    expect(screen.queryByRole('button', { name: /Load more/ })).not.toBeInTheDocument();
  });
});
