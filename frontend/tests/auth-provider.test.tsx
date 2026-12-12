import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_EXPIRED_EVENT } from '@/lib/api';
import { makeUser } from './helpers';

const auth = { me: vi.fn(), login: vi.fn(), logout: vi.fn(), register: vi.fn() };
vi.mock('@/services/auth', () => ({ authService: { me: () => auth.me(), login: (v: unknown) => auth.login(v), logout: () => auth.logout(), register: (v: unknown) => auth.register(v) } }));

import { AuthProvider, useAuth } from '@/hooks/use-auth';

/** Stand-ins for two areas of the site: the public header and the dashboard. */
function Header() {
  const { status } = useAuth();
  return <p>header: {status}</p>;
}
function Dashboard() {
  const { status, login, logout } = useAuth();
  return (
    <div>
      <p>dashboard: {status}</p>
      <button type="button" onClick={() => void login({ identifier: 'a@b.c', password: 'x' } as never)}>sign in</button>
      <button type="button" onClick={() => void logout()}>sign out</button>
    </div>
  );
}

beforeEach(() => { Object.values(auth).forEach((f) => f.mockReset()); });

describe('AuthProvider (one for the whole site)', () => {
  it('makes no request for a visitor who never signed in', () => {
    render(<AuthProvider checkSession={false}><Header /></AuthProvider>);
    expect(screen.getByText('header: unauthenticated')).toBeInTheDocument();
    expect(auth.me).not.toHaveBeenCalled();
  });

  it('a sign-in in one area shows in every area at once', async () => {
    auth.login.mockResolvedValue(makeUser());
    auth.logout.mockResolvedValue({ ok: true });
    render(<AuthProvider checkSession={false}><Header /><Dashboard /></AuthProvider>);

    await userEvent.click(screen.getByRole('button', { name: 'sign in' }));
    expect(await screen.findByText('header: authenticated')).toBeInTheDocument();
    expect(screen.getByText('dashboard: authenticated')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'sign out' }));
    expect(await screen.findByText('header: unauthenticated')).toBeInTheDocument();
    expect(screen.getByText('dashboard: unauthenticated')).toBeInTheDocument();
  });

  it('asks the API once at page load when the marker says someone may be signed in', async () => {
    auth.me.mockResolvedValue(makeUser());
    render(<AuthProvider><Header /></AuthProvider>);
    expect(screen.getByText('header: loading')).toBeInTheDocument();
    expect(await screen.findByText('header: authenticated')).toBeInTheDocument();
    expect(auth.me).toHaveBeenCalledTimes(1);
  });

  it('when the session ends elsewhere, every area shows signed out', async () => {
    auth.me.mockResolvedValue(makeUser());
    render(<AuthProvider><Header /><Dashboard /></AuthProvider>);
    await screen.findByText('header: authenticated');
    act(() => { window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT)); });
    await waitFor(() => expect(screen.getByText('header: unauthenticated')).toBeInTheDocument());
    expect(screen.getByText('dashboard: unauthenticated')).toBeInTheDocument();
  });
});
