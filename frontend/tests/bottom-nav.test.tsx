import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@/types';
import { makeUser } from './helpers';

let pathname = '/';
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
let auth: { status: 'loading' | 'authenticated' | 'unauthenticated'; user: User | null };
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => auth }));
vi.mock('@/services/notifications', () => ({ notificationsService: { list: vi.fn().mockResolvedValue({ unreadCount: 3 }) } }));

import { BottomNav, isAuctionPage } from '@/components/layout/bottom-nav';

beforeEach(() => { pathname = '/'; auth = { status: 'unauthenticated', user: null }; });

describe('BottomNav (phones)', () => {
  it('gives visitors five labelled tabs, sending account tabs through sign-in', () => {
    render(<BottomNav />);
    const nav = screen.getByRole('navigation', { name: 'Main menu' });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Auctions' })).toHaveAttribute('href', '/auctions');
    expect(screen.getByRole('link', { name: 'My bids' })).toHaveAttribute('href', '/login?next=%2Fdashboard%2Fauctions');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });

  it('shows the account tab and unread alerts once signed in', async () => {
    auth = { status: 'authenticated', user: makeUser() };
    pathname = '/dashboard/notifications';
    render(<BottomNav />);
    expect(screen.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/dashboard/account');
    expect(await screen.findByRole('link', { name: 'Alerts, 3 unread' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'My bids' })).toHaveAttribute('href', '/dashboard/auctions');
  });

  it('steps aside on a single auction page, where the bid bar takes the bottom of the screen', () => {
    pathname = '/am/auctions/abc';
    const { container } = render(<BottomNav />);
    expect(container).toBeEmptyDOMElement();
    expect(isAuctionPage('/auctions')).toBe(false);
    expect(isAuctionPage('/auctions/abc')).toBe(true);
  });
});
