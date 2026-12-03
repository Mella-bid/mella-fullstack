import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { askToSendMessages } from '@/lib/telegram-runtime';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
const forgotPassword = vi.fn();
const resetPassword = vi.fn();
vi.mock('@/services/auth', () => ({ authService: { forgotPassword: (...a: unknown[]) => forgotPassword(...a), resetPassword: (...a: unknown[]) => resetPassword(...a) } }));

import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';

async function toCodeStep() {
  forgotPassword.mockResolvedValue({ ok: true });
  render(<ForgotPasswordForm />);
  await userEvent.type(screen.getByLabelText('Email or phone number'), 'abel@example.com');
  await userEvent.click(screen.getByRole('button', { name: 'Send code' }));
  await screen.findByLabelText('6-digit code');
}
async function fill(code: string) {
  await userEvent.type(screen.getByLabelText('6-digit code'), code);
  await userEvent.type(screen.getByLabelText('New password'), 'Brand-new-pass-7');
  await userEvent.type(screen.getByLabelText('Confirm new password'), 'Brand-new-pass-7');
  await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
}

describe('Forgot password', () => {
  it('asks for a code, then changes the password and returns to sign-in', async () => {
    resetPassword.mockResolvedValue({ ok: true });
    await toCodeStep();
    expect(forgotPassword).toHaveBeenCalledWith('abel@example.com');
    expect(screen.getByRole('button', { name: /Send a new code in/ })).toBeDisabled();
    await fill('012345');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login?reset=1'));
    expect(resetPassword).toHaveBeenCalledWith('abel@example.com', { code: '012345', newPassword: 'Brand-new-pass-7', confirmPassword: 'Brand-new-pass-7' });
  });

  it('shows a wrong code on the code field and stays on the page', async () => {
    resetPassword.mockRejectedValue(new ApiError('x', 400, 'RESET_CODE_INVALID', { code: ['That code is not correct or has expired.'] }));
    await toCodeStep();
    await fill('999999');
    expect(await screen.findByText('That code is not correct or has expired.')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('Permission for bot messages', () => {
  const requestWriteAccess = vi.fn();
  const open = (user: Record<string, unknown>) => {
    document.documentElement.dataset.telegram = 'true';
    window.Telegram = { WebApp: { requestWriteAccess, isVersionAtLeast: () => true, initDataUnsafe: { user } } as never };
  };
  beforeEach(() => localStorage.clear());
  afterEach(() => { delete document.documentElement.dataset.telegram; delete window.Telegram; });

  it('asks once, and never when already allowed or outside Telegram', () => {
    askToSendMessages();
    open({ id: 1, allows_write_to_pm: true });
    askToSendMessages();
    expect(requestWriteAccess).not.toHaveBeenCalled();
    open({ id: 2 });
    askToSendMessages();
    askToSendMessages();
    expect(requestWriteAccess).toHaveBeenCalledTimes(1);
  });
});
