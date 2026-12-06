import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { makeUser } from './helpers';

const replace = vi.fn();
let query = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  useSearchParams: () => query,
  usePathname: () => '/login',
}));
const login = vi.fn();
let status: 'loading' | 'authenticated' | 'unauthenticated' = 'unauthenticated';
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ login, status }) }));

import { LoginForm } from '@/components/auth/login-form';

beforeEach(() => { query = new URLSearchParams(); status = 'unauthenticated'; login.mockReset(); });

describe('LoginForm', () => {
  it('shows validation messages and does not call the API for empty input', async () => {
    render(<LoginForm />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your email or phone number.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('signs in and goes to the dashboard', async () => {
    login.mockResolvedValue(makeUser());
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText('Email or phone number'), 'muluken@example.com');
    await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'correct-horse-9');
    await userEvent.click(screen.getByLabelText(/Keep me signed in/));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(login).toHaveBeenCalledWith({ identifier: 'muluken@example.com', password: 'correct-horse-9', rememberMe: true }));
    expect(replace).toHaveBeenCalledWith('/dashboard');
  });

  it('sends staff to the admin workspace when there is no ?next=', async () => {
    login.mockResolvedValue(makeUser({ isStaff: true }));
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText('Email or phone number'), 'staff@example.com');
    await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'correct-horse-9');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/admin'));
  });

  it('honours a safe ?next= and ignores an open-redirect attempt', async () => {
    login.mockResolvedValue(makeUser());
    query = new URLSearchParams('next=/dashboard/activity');
    const { unmount } = render(<LoginForm />);
    await userEvent.type(screen.getByLabelText('Email or phone number'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard/activity'));
    unmount(); replace.mockClear();

    query = new URLSearchParams('next=//evil.example');
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText('Email or phone number'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'));
  });

  it('drops a language prefix from a dashboard or admin ?next= (those pages have none)', async () => {
    login.mockResolvedValue(makeUser());
    query = new URLSearchParams('next=/am/admin/payments');
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText('Email or phone number'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/admin/payments'));
  });

  it('shows the API error without leaking which part was wrong', async () => {
    login.mockRejectedValue(new ApiError('The details you entered don’t match an account.', 401, 'INVALID_CREDENTIALS'));
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText('Email or phone number'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('The details you entered don’t match an account.')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it('switches to the language saved on the account', async () => {
    login.mockResolvedValue(makeUser({ preferredLanguage: 'am' }));
    query = new URLSearchParams('next=/auctions/42');
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText('Email or phone number'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/am/auctions/42'));
    expect(document.cookie).toContain('NEXT_LOCALE=am');
  });

  it('keeps the language picked just before signing in, over the one saved on the account', async () => {
    login.mockResolvedValue(makeUser({ preferredLanguage: 'am' }));
    sessionStorage.setItem('mella_language_picked', '1');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    query = new URLSearchParams('next=/auctions/42');
    render(<LoginForm />);
    await userEvent.type(screen.getByLabelText('Email or phone number'), 'a@b.co');
    await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/auctions/42'));
    expect(fetchMock.mock.calls[0][1]?.body).toBe('{"preferredLanguage":"en"}');
    fetchMock.mockRestore();
  });

  it('toggles password visibility', async () => {
    render(<LoginForm />);
    const input = screen.getByLabelText('Password', { exact: true });
    expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: /show password/i }));
    expect(input).toHaveAttribute('type', 'text');
  });

  it('skips the form when already signed in', () => {
    status = 'authenticated';
    render(<LoginForm />);
    expect(replace).toHaveBeenCalledWith('/dashboard');
  });
});
