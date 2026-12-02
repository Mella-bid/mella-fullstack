import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import type { User } from '@/types';
import { makeUser } from './helpers';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }), useSearchParams: () => new URLSearchParams('next=/dashboard/auctions') }));
const setUser = vi.fn();
let authUser: User | null = null;
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user: authUser, setUser }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
const telegramSignIn = vi.fn();
vi.mock('@/services/auth', () => ({ authService: { telegramSignIn: (...a: unknown[]) => telegramSignIn(...a) } }));
const linkTelegram = vi.fn();
const unlinkTelegram = vi.fn();
vi.mock('@/services/profile', () => ({ profileService: { linkTelegram: (...a: unknown[]) => linkTelegram(...a), unlinkTelegram: () => unlinkTelegram() } }));

import { ContinueWithTelegram, TelegramCard, TelegramLinkBanner } from '@/components/telegram/telegram-account';

/** Pretend to run inside the Telegram Mini App with signed launch data. */
function insideTelegram() {
  document.documentElement.dataset.telegram = 'true';
  window.Telegram = { WebApp: { initData: 'query_id=AA&user=%7B%7D&auth_date=1&hash=abc', initDataUnsafe: { user: { id: 42, first_name: 'Abel', username: 'abel_m' } } } as never };
}

beforeEach(() => { authUser = null; try { localStorage.clear(); } catch { /* ignore */ } });
afterEach(() => { delete document.documentElement.dataset.telegram; delete window.Telegram; });

describe('Continue with Telegram (login page)', () => {
  it('is not shown in an ordinary browser', () => {
    render(<ContinueWithTelegram />);
    expect(screen.queryByRole('button', { name: /Telegram/ })).not.toBeInTheDocument();
  });

  it('signs in with the signed Telegram data and goes where the person was heading', async () => {
    insideTelegram();
    telegramSignIn.mockResolvedValue(makeUser({ telegramLinked: true }));
    render(<ContinueWithTelegram />);
    await userEvent.click(await screen.findByRole('button', { name: 'Continue as Abel with Telegram' }));
    expect(telegramSignIn).toHaveBeenCalledWith('query_id=AA&user=%7B%7D&auth_date=1&hash=abc');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard/auctions'));
    expect(setUser).toHaveBeenCalled();
  });

  it('explains how to link when nothing is linked yet', async () => {
    insideTelegram();
    telegramSignIn.mockRejectedValue(new ApiError('No Mella account is linked…', 404, 'TELEGRAM_NOT_LINKED'));
    render(<ContinueWithTelegram />);
    await userEvent.click(await screen.findByRole('button', { name: /Continue as Abel/ }));
    expect(await screen.findByText(/Sign in below with your email or phone once/)).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('Link banner (dashboard)', () => {
  it('offers to link once signed in inside Telegram, then disappears', async () => {
    insideTelegram();
    authUser = makeUser();
    linkTelegram.mockResolvedValue(makeUser({ telegramLinked: true, telegramUsername: 'abel_m' }));
    render(<TelegramLinkBanner />);
    expect(await screen.findByText('Link this Telegram account (@abel_m)?')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Link Telegram' }));
    expect(linkTelegram).toHaveBeenCalledWith('query_id=AA&user=%7B%7D&auth_date=1&hash=abc');
    expect(setUser).toHaveBeenCalledWith(expect.objectContaining({ telegramLinked: true }));
  });

  it('stays hidden when already linked, outside Telegram, or after "Not now"', async () => {
    insideTelegram();
    authUser = makeUser({ telegramLinked: true });
    const { unmount } = render(<TelegramLinkBanner />);
    expect(screen.queryByText(/Link this Telegram account/)).not.toBeInTheDocument();
    unmount();

    authUser = makeUser();
    const second = render(<TelegramLinkBanner />);
    await userEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(screen.queryByText(/Link this Telegram account/)).not.toBeInTheDocument();
    second.unmount();
    render(<TelegramLinkBanner />); // remembered for this Telegram account
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/Link this Telegram account/)).not.toBeInTheDocument();
  });
});

describe('Telegram card (settings)', () => {
  it('shows the link and unlinks after confirmation', async () => {
    unlinkTelegram.mockResolvedValue(makeUser());
    render(<TelegramCard user={makeUser({ telegramLinked: true, telegramUsername: 'abel_m' })} />);
    expect(screen.getByText(/as @abel_m/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Unlink/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, unlink' }));
    expect(unlinkTelegram).toHaveBeenCalled();
  });

  it('outside Telegram, explains where to link instead of offering a button that cannot work', () => {
    render(<TelegramCard user={makeUser()} />);
    expect(screen.queryByRole('button', { name: /Link/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Mella in Telegram' })).toHaveAttribute('href', 'https://t.me/MellaBidsBot?startapp');
  });
});
