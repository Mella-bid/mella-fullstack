import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeUser } from './helpers';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn() }), usePathname: () => '/dashboard/activity', useSearchParams: () => new URLSearchParams() }));
let state: { status: string; user: unknown } = { status: 'loading', user: null };
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ ...state, logout: vi.fn() }) }));
vi.mock('@/services/notifications', () => ({ notificationsService: { list: vi.fn().mockResolvedValue({ unreadCount: 2 }) } }));

import { DashboardShell } from '@/components/dashboard/shell';
import { ToastProvider } from '@/hooks/use-toast';

const ui = () => render(<ToastProvider><DashboardShell><p>secret dashboard content</p></DashboardShell></ToastProvider>);
beforeEach(() => replace.mockClear());

describe('protected dashboard', () => {
  it('redirects unauthenticated visitors to login and hides content', () => {
    state = { status: 'unauthenticated', user: null };
    ui();
    expect(replace).toHaveBeenCalledWith('/login?next=%2Fdashboard%2Factivity');
    expect(screen.queryByText('secret dashboard content')).not.toBeInTheDocument();
  });

  it('does not render content while the session is being checked', () => {
    state = { status: 'loading', user: null };
    ui();
    expect(screen.queryByText('secret dashboard content')).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it('renders the dashboard for an authenticated user', async () => {
    state = { status: 'authenticated', user: makeUser() };
    ui();
    expect(await screen.findByText('secret dashboard content')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});
