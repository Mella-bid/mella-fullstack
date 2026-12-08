import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChapaCheck } from '@/services/auctions';

let search = new URLSearchParams();
vi.mock('next/navigation', () => ({ useSearchParams: () => search, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/' }));
const checkChapa = vi.fn();
vi.mock('@/services/auctions', () => ({ paymentsService: { checkChapa: (ref: string) => checkChapa(ref) } }));

import { ChapaReturn } from '@/components/dashboard/chapa-return';

const REF = 'MEL1ED902AA84574D61B';
const result = (over: Partial<ChapaCheck>): ChapaCheck => ({
  paymentId: 'p1', txRef: REF, status: 'EXPIRED', category: 'REGISTRATION_FEE', amount: '200.00', expectedAmount: '200.00',
  paymentMethod: null, auction: { id: 'a1', title: 'Smart TV' }, registrationId: 'r1', checkoutUrl: null, failure: null, ...over,
});

describe('Chapa return page', () => {
  beforeEach(() => { search = new URLSearchParams(`tx_ref=${REF}`); checkChapa.mockReset(); });

  it('says a payment was confirmed', async () => {
    checkChapa.mockResolvedValue(result({ status: 'APPROVED' }));
    render(<ChapaReturn />);
    expect(await screen.findByText('Payment confirmed')).toBeInTheDocument();
    expect(checkChapa).toHaveBeenCalledWith(REF);
  });

  it('explains a known Chapa reason in plain words', async () => {
    checkChapa.mockResolvedValue(result({ failure: { kind: 'FAILED', reason: 'INSUFFICIENT_FUNDS' } }));
    render(<ChapaReturn />);
    expect(await screen.findByText('Payment not completed')).toBeInTheDocument();
    expect(screen.getByText(/not enough money in the account or wallet/)).toBeInTheDocument();
    expect(screen.getByText(/No money was taken/)).toBeInTheDocument();
  });

  it('passes on Chapa’s own sentence when the reason is not a known code', async () => {
    checkChapa.mockResolvedValue(result({ failure: { kind: 'FAILED', reason: 'Card expired' } }));
    render(<ChapaReturn />);
    expect(await screen.findByText('Reason: Card expired')).toBeInTheDocument();
  });

  it('names a cancelled or unfinished payment', async () => {
    checkChapa.mockResolvedValue(result({ failure: { kind: 'CANCELLED', reason: null } }));
    const { unmount } = render(<ChapaReturn />);
    expect(await screen.findByText('Payment cancelled')).toBeInTheDocument();
    expect(screen.getByText(/cancelled before it was completed/)).toBeInTheDocument();
    unmount();
    checkChapa.mockResolvedValue(result({ failure: { kind: 'EXPIRED', reason: null } }));
    render(<ChapaReturn />);
    expect(await screen.findByText('Payment not finished')).toBeInTheDocument();
    expect(screen.getByText(/not finished in time/)).toBeInTheDocument();
  });

  it('refuses a reference that is not Mella’s', async () => {
    search = new URLSearchParams('tx_ref=SOMETHING-ELSE');
    render(<ChapaReturn />);
    expect(await screen.findByText('We could not find this payment.')).toBeInTheDocument();
    expect(checkChapa).not.toHaveBeenCalled();
  });
});
