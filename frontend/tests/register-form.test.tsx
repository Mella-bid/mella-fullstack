import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { makeUser } from './helpers';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/register' }));
const register = vi.fn();
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ register, status: 'unauthenticated' }) }));

import { RegisterForm } from '@/components/auth/register-form';

beforeEach(() => { register.mockReset(); replace.mockReset(); });

async function fill(over: Record<string, string> = {}) {
  const v = { name: 'Muluken Bekele', email: 'muluken@example.com', phone: '0912 345 678', pw: 'correct-horse-9', confirm: 'correct-horse-9', ...over };
  await userEvent.type(screen.getByLabelText('Full name'), v.name);
  await userEvent.type(screen.getByLabelText('Email address'), v.email);
  await userEvent.type(screen.getByLabelText('Phone number'), v.phone);
  await userEvent.type(screen.getByLabelText('Password', { exact: true }), v.pw);
  await userEvent.type(screen.getByLabelText('Confirm password'), v.confirm);
}

describe('RegisterForm', () => {
  it('blocks submission and lists what is missing', async () => {
    render(<RegisterForm />);
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Enter your full name.')).toBeInTheDocument();
    expect(screen.getByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your phone number.')).toBeInTheDocument();
    expect(screen.getByText(/accept the terms/i)).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('flags mismatched passwords', async () => {
    render(<RegisterForm />);
    await fill({ confirm: 'something-else-1' });
    await userEvent.click(screen.getByLabelText(/I accept the/));
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('registers, then offers to connect Telegram before the dashboard', async () => {
    register.mockResolvedValue(makeUser());
    render(<RegisterForm />);
    await fill();
    await userEvent.click(screen.getByLabelText(/I accept the/));
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(register).toHaveBeenCalledTimes(1));
    expect(register.mock.calls[0][0]).toMatchObject({ fullName: 'Muluken Bekele', email: 'muluken@example.com', acceptTerms: true, preferredLanguage: 'en' });
    expect(replace).toHaveBeenCalledWith('/dashboard/connect-telegram?next=%2Fdashboard');
  });

  it('maps API field errors (duplicate email) onto the field', async () => {
    register.mockImplementation(async () => { throw new ApiError('Invalid', 409, 'CONFLICT', { email: ['An account with this email already exists.'] }); });
    render(<RegisterForm />);
    await fill();
    await userEvent.click(screen.getByLabelText(/I accept the/));
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('An account with this email already exists.')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});
