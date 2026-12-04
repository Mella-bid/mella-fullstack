import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BidHistory } from '@/components/auctions/auction-showcase';
import type { PublicBid } from '@/types/admin';

const bid = (id: string, bidder: string, bidderNumber: number) => ({ id, bidder, bidderNumber, amount: '500', createdAt: new Date().toISOString() }) as unknown as PublicBid;
const bids = [bid('1', '@abe•••in', 4), bid('2', '@cha•••la', 2), bid('3', 'Bidder 3', 3)];

describe('BidHistory', () => {
  it('shows visitors partly hidden Telegram names, or a number without one', () => {
    render(<BidHistory bids={bids} />);
    for (const name of ['@abe•••in', '@cha•••la', 'Bidder 3']) expect(screen.getByText(name)).toBeInTheDocument();
  });

  it('shows people their own name in full, and nobody else’s', () => {
    render(<BidHistory bids={bids} me={{ number: 4, username: 'abelmesfin' }} />);
    expect(screen.getByText('@abelmesfin (you)')).toBeInTheDocument();
    expect(screen.getByText('@cha•••la')).toBeInTheDocument();
  });
});
