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
const register = vi.fn();
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user: authUser, setUser, register, status: 'unauthenticated' }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
const telegramSignIn = vi.fn();
vi.mock('@/services/auth', () => ({ authService: { telegramSignIn: (...a: unknown[]) => telegramSignIn(...a) } }));
const linkTelegram = vi.fn();
const unlinkTelegram = vi.fn();
const setTelegramAlerts = vi.fn();
vi.mock('@/services/profile', () => ({ profileService: { update: () => Promise.resolve(), linkTelegram: (...a: unknown[]) => linkTelegram(...a), unlinkTelegram: () => unlinkTelegram(), setTelegramAlerts: (on: boolean) => setTelegramAlerts(on) } }));

import { ContinueWithTelegram, TelegramCard, TelegramLinkBanner } from '@/components/telegram/telegram-account';
import { RegisterForm } from '@/components/auth/register-form';

/** Pretend to run inside the Telegram Mini App with signed launch data. */
function insideTelegram(extra: Record<string, unknown> = {}) {
  document.documentElement.dataset.telegram = 'true';
  window.Telegram = { WebApp: { initData: 'query_id=AA&user=%7B%7D&auth_date=1&hash=abc', initDataUnsafe: { user: { id: 42, first_name: 'Abel', last_name: 'Mesfin', username: 'abel_m' } }, ...extra } as never };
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

  it('offers to create an account when this Telegram has none yet (not a dead end)', async () => {
    insideTelegram();
    telegramSignIn.mockRejectedValue(new ApiError('No Mella account is linked…', 404, 'TELEGRAM_NOT_LINKED'));
    render(<ContinueWithTelegram />);
    await userEvent.click(await screen.findByRole('button', { name: /Continue as Abel/ }));
    expect(await screen.findByRole('link', { name: 'Create my Mella account' })).toHaveAttribute('href', '/register');
    expect(screen.getByText(/Already have an account?/)).toBeInTheDocument();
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

  it('turns alerts off', async () => {
    setTelegramAlerts.mockResolvedValue(makeUser({ telegramLinked: true, telegramAlerts: false }));
    render(<TelegramCard user={makeUser({ telegramLinked: true, telegramAlerts: true })} />);
    await userEvent.click(screen.getByRole('checkbox', { name: /Send me alerts/ }));
    expect(setTelegramAlerts).toHaveBeenCalledWith(false);
  });

  it('outside Telegram, explains where to link instead of offering a button that cannot work', () => {
    render(<TelegramCard user={makeUser()} />);
    expect(screen.queryByRole('button', { name: /Link/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Mella in Telegram' })).toHaveAttribute('href', 'https://t.me/MellaBidsBot?startapp');
  });
});

describe('Sign-up inside Telegram', () => {
  const fill = async () => {
    await userEvent.type(screen.getByLabelText('Email address'), 'abel@example.com');
    await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'correct-horse-9');
    await userEvent.type(screen.getByLabelText('Confirm password'), 'correct-horse-9');
    await userEvent.click(screen.getByRole('checkbox'));
  };

  it('fills in the name from Telegram and links the new account to it', async () => {
    insideTelegram();
    register.mockResolvedValue(makeUser({ telegramLinked: true }));
    render(<RegisterForm />);
    expect(await screen.findByText(/signing up with Telegram/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Full name')).toHaveValue('Abel Mesfin'));
    await userEvent.type(screen.getByLabelText('Phone number'), '0912345678');
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(register).toHaveBeenCalledTimes(1));
    expect(register.mock.calls[0][1]).toEqual({ initData: 'query_id=AA&user=%7B%7D&auth_date=1&hash=abc', contact: undefined });
  });

  it('uses the phone number Telegram shares, and sends its signed proof only while unchanged', async () => {
    const requestContact = vi.fn((cb: (ok: boolean, r: unknown) => void) => cb(true, { status: 'sent', response: 'contact=SIGNED&hash=1', responseUnsafe: { contact: { phone_number: '251912345678', user_id: 42 } } }));
    insideTelegram({ requestContact, isVersionAtLeast: () => true });
    register.mockResolvedValue(makeUser());
    render(<RegisterForm />);
    await userEvent.click(await screen.findByRole('button', { name: 'Use my Telegram phone number' }));
    expect(screen.getByLabelText('Phone number')).toHaveValue('+251912345678');
    expect(screen.getByText('Verified by Telegram')).toBeInTheDocument();
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(register).toHaveBeenCalledTimes(1));
    expect(register.mock.calls[0][1]).toMatchObject({ contact: 'contact=SIGNED&hash=1' });
  });

  it('shows no Telegram extras in an ordinary browser', () => {
    render(<RegisterForm />);
    expect(screen.queryByText(/Signing up with Telegram/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Telegram phone/ })).not.toBeInTheDocument();
  });
});
