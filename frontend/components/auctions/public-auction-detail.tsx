'use client';

import { AuctionRoom } from './auction-room';

/** The public auction page. Taking part (sign in, register, pay, bid) happens on this same page. */
export function PublicAuctionDetail({ id }: { id: string }) {
  return <AuctionRoom id={id} />;
}
