import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { makeUser } from './helpers';

const setUser = vi.fn();
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ setUser }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
const sendEmailCode = vi.fn();
const verifyEmail = vi.fn();
vi.mock('@/services/profile', () => ({ profileService: { sendEmailCode: () => sendEmailCode(), verifyEmail: (c: string) => verifyEmail(c) } }));

import { VerifyEmail } from '@/components/auth/verify-email';

describe('VerifyEmail', () => {
  it('sends a code, then verifies it', async () => {
    const onVerified = vi.fn();
    sendEmailCode.mockResolvedValue({ ok: true });
    verifyEmail.mockResolvedValue(makeUser({ emailVerified: true }));
    render(<VerifyEmail user={makeUser()} onVerified={onVerified} />);
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }));
    await userEvent.type(await screen.findByLabelText(/Code sent to/), '012345');
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(verifyEmail).toHaveBeenCalledWith('012345');
    expect(onVerified).toHaveBeenCalled();
    expect(setUser).toHaveBeenCalledWith(expect.objectContaining({ emailVerified: true }));
  });

  it('still lets people enter an earlier code when they ask too often', async () => {
    sendEmailCode.mockRejectedValue(new ApiError('One code a minute.', 429, 'TOO_MANY_CODES'));
    render(<VerifyEmail user={makeUser()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }));
    expect(await screen.findByText('One code a minute.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Code sent to/)).toBeInTheDocument();
  });
});
