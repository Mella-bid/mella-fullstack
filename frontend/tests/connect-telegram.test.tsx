import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import type { User } from '@/types';
import { makeUser } from './helpers';

const replace = vi.fn();
let search = new URLSearchParams('next=/auctions/abc');
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }), useSearchParams: () => search }));
const setUser = vi.fn();
let authUser: User | null = null;
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user: authUser, setUser }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
const svc = { startTelegramConnect: vi.fn(), telegramConnectStatus: vi.fn(), confirmTelegramConnect: vi.fn(), cancelTelegramConnect: vi.fn() };
vi.mock('@/services/profile', () => ({ profileService: new Proxy({}, { get: (_t, k: string) => (...a: unknown[]) => (svc as Record<string, (...x: unknown[]) => unknown>)[k]?.(...a) }) }));

import { ConnectTelegram } from '@/components/telegram/connect-telegram';
import { ConnectTelegramStep } from '@/components/telegram/connect-telegram-step';
import { TelegramConnectBanner } from '@/components/telegram/telegram-account';

const ID = '7f1c2d3e-0000-4000-8000-000000000001';
const waiting = { id: ID, status: 'waiting', expiresAt: '2026-12-12T12:10:00Z', telegram: null, startParam: 'c_abc' };
const started = { ...waiting, startParam: undefined, status: 'started', telegram: { username: 'abel_m', name: 'Abel' } };

beforeEach(() => {
  Object.values(svc).forEach((f) => f.mockReset());
  replace.mockReset(); setUser.mockReset();
  authUser = makeUser();
  search = new URLSearchParams('next=/auctions/abc');
  try { localStorage.clear(); } catch { /* ignore */ }
});
afterEach(() => { vi.useRealTimers(); delete window.Telegram; delete document.documentElement.dataset.telegram; });

describe('Connect Telegram', () => {
  it('opens the bot with a one-time link, then asks the owner to confirm who pressed Start', async () => {
    svc.startTelegramConnect.mockResolvedValue(waiting);
    svc.telegramConnectStatus.mockResolvedValue(started);
    const linked = makeUser({ telegramLinked: true, telegramUsername: 'abel_m' });
    svc.confirmTelegramConnect.mockResolvedValue({ ...started, status: 'linked', user: linked });
    const onLinked = vi.fn();
    render(<ConnectTelegram onLinked={onLinked} />);

    await userEvent.click(screen.getByRole('button', { name: 'Connect Telegram' }));
    const open = await screen.findByRole('link', { name: 'Open Telegram' });
    expect(open).toHaveAttribute('href', 'https://t.me/MellaBidsBot?start=c_abc');
    expect(open).toHaveAttribute('target', '_blank');

    // Coming back from Telegram checks at once.
    act(() => { window.dispatchEvent(new Event('focus')); });
    expect(await screen.findByText('Is this your Telegram account?')).toBeInTheDocument();
    expect(screen.getByText('@abel_m')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Yes, that’s me' }));
    expect(svc.confirmTelegramConnect).toHaveBeenCalledWith(ID);
    await waitFor(() => expect(onLinked).toHaveBeenCalledWith(linked));
    expect(screen.getByText(/Telegram connected/)).toBeInTheDocument();
  });

  it('checks on a timer while waiting', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    svc.startTelegramConnect.mockResolvedValue(waiting);
    svc.telegramConnectStatus.mockResolvedValue(started);
    const { unmount } = render(<ConnectTelegram autoStart onLinked={vi.fn()} />);
    await screen.findByRole('link', { name: 'Open Telegram' });
    await act(async () => { await vi.advanceTimersByTimeAsync(2600); });
    expect(svc.telegramConnectStatus).toHaveBeenCalledWith(ID);
    expect(await screen.findByText('Is this your Telegram account?')).toBeInTheDocument();
    // Stop the component's timer while the fake clock is still in place.
    unmount();
    vi.useRealTimers();
  });

  it('lets the owner say no', async () => {
    svc.startTelegramConnect.mockResolvedValue(waiting);
    svc.telegramConnectStatus.mockResolvedValue(started);
    svc.cancelTelegramConnect.mockResolvedValue({ ...started, status: 'cancelled' });
    const onLinked = vi.fn();
    render(<ConnectTelegram autoStart onLinked={onLinked} />);
    await screen.findByRole('link', { name: 'Open Telegram' });
    act(() => { window.dispatchEvent(new Event('focus')); });
    await userEvent.click(await screen.findByRole('button', { name: 'No, cancel' }));
    expect(await screen.findByText(/Nothing was connected/)).toBeInTheDocument();
    expect(onLinked).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('explains when that Telegram belongs to another Mella account', async () => {
    svc.startTelegramConnect.mockResolvedValue(waiting);
    svc.telegramConnectStatus.mockResolvedValue({ ...started, problem: 'TELEGRAM_ALREADY_LINKED' });
    render(<ConnectTelegram autoStart onLinked={vi.fn()} />);
    await screen.findByRole('link', { name: 'Open Telegram' });
    act(() => { window.dispatchEvent(new Event('focus')); });
    expect(await screen.findByText(/@abel_m is already connected to another Mella account/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yes, that’s me' })).not.toBeInTheDocument();
  });
});

describe('Step after signing up in a browser', () => {
  it('offers Telegram and lets them skip to where they were going', async () => {
    svc.startTelegramConnect.mockResolvedValue(waiting);
    render(<ConnectTelegramStep />);
    expect(screen.getByRole('heading', { name: 'Get your alerts on Telegram' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Open Telegram' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Later' }));
    expect(replace).toHaveBeenCalledWith('/auctions/abc');
  });

  it('moves on when Telegram is not set up on the server', async () => {
    svc.startTelegramConnect.mockRejectedValue(new ApiError('Telegram is not set up yet.', 503, 'TELEGRAM_NOT_CONFIGURED'));
    render(<ConnectTelegramStep />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/auctions/abc'));
  });

  it('never sends anyone to an outside address', async () => {
    search = new URLSearchParams('next=https://evil.example');
    authUser = makeUser({ telegramLinked: true });
    render(<ConnectTelegramStep />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'));
  });
});

describe('Dashboard banner (browser)', () => {
  it('shows for customers without Telegram, and "Not now" hides it', async () => {
    render(<TelegramConnectBanner />);
    expect(await screen.findByText('Get bid alerts on Telegram')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByText('Get bid alerts on Telegram')).not.toBeInTheDocument();
    expect(localStorage.getItem('mella:telegram-connect-dismissed:u1')).toBe('1');
  });

  it('is hidden for staff and for connected accounts', () => {
    authUser = makeUser({ isStaff: true });
    const { unmount } = render(<TelegramConnectBanner />);
    expect(screen.queryByText('Get bid alerts on Telegram')).not.toBeInTheDocument();
    unmount();
    authUser = makeUser({ telegramLinked: true });
    render(<TelegramConnectBanner />);
    expect(screen.queryByText('Get bid alerts on Telegram')).not.toBeInTheDocument();
  });
});
