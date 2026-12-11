import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@/types';
import { makeUser } from './helpers';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }) }));
const logout = vi.fn();
const refresh = vi.fn();
let auth: { status: 'loading' | 'authenticated' | 'unauthenticated'; user: User | null };
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ ...auth, logout, refresh }) }));

import { SiteNav } from '@/components/landing/nav';

beforeEach(() => { auth = { status: 'unauthenticated', user: null }; });

describe('SiteNav', () => {
  it('offers Log in and Register to visitors', () => {
    render(<SiteNav />);
    // Wide screens and phones each have their own Log in button.
    for (const link of screen.getAllByRole('link', { name: 'Log in' })) expect(link).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: /Register/ })).toHaveAttribute('href', '/register');
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
  });

  it('shows Dashboard and an account menu once signed in, instead of Log in / Register', async () => {
    auth = { status: 'authenticated', user: makeUser() };
    render(<SiteNav signedInHint />);
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Register/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Dashboard/ })[0]).toHaveAttribute('href', '/dashboard');

    await userEvent.click(screen.getByRole('button', { name: /Account menu/ }));
    const menu = screen.getByRole('menu', { name: 'Account' });
    expect(menu).toHaveTextContent('muluken@example.com');
    expect(screen.getByRole('menuitem', { name: 'My auctions' })).toHaveAttribute('href', '/dashboard/auctions');
    expect(screen.queryByRole('menuitem', { name: 'Admin workspace' })).not.toBeInTheDocument(); // customers only see their own area

    await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('gives staff a link to the admin workspace as well', async () => {
    auth = { status: 'authenticated', user: makeUser({ isStaff: true }) };
    render(<SiteNav signedInHint />);
    await userEvent.click(screen.getByRole('button', { name: /Account menu/ }));
    expect(screen.getByRole('menuitem', { name: 'Admin workspace' })).toHaveAttribute('href', '/admin');
  });

  it('has no hamburger menu: phones get a labelled account button and the bottom menu', () => {
    auth = { status: 'authenticated', user: makeUser() };
    render(<SiteNav signedInHint />);
    expect(screen.queryByRole('button', { name: /Open menu/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/dashboard/account');
  });

  it('holds the space while it checks a probable session, without flashing Log in', () => {
    auth = { status: 'loading', user: null };
    render(<SiteNav signedInHint />);
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();
  });

  it('closes the account menu with Escape', async () => {
    auth = { status: 'authenticated', user: makeUser() };
    render(<SiteNav signedInHint />);
    await userEvent.click(screen.getByRole('button', { name: /Account menu/ }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
