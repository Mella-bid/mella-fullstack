import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { etb, statusInfo } from '@/lib/format';
import { setReauthHandler, withReauth } from '@/lib/reauth';
import { paymentSchema } from '@/components/auctions/payment-form';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/admin', useSearchParams: () => new URLSearchParams() }));
let perms: string[] = [];
vi.mock('@/hooks/use-admin', () => ({ useAdmin: () => ({ can: (...p: string[]) => p.some((x) => perms.includes(x)), me: null, status: 'ready', isHeadOf: () => false, reload: vi.fn() }) }));

import { Gate } from '@/components/admin/ui';

describe('step-up re-authentication', () => {
  beforeEach(() => setReauthHandler(null));

  it('asks for the password once and retries the sensitive call', async () => {
    const handler = vi.fn().mockResolvedValue(true);
    setReauthHandler(handler);
    const call = vi.fn()
      .mockRejectedValueOnce(new ApiError('Confirm your password', 403, 'REAUTH_REQUIRED'))
      .mockResolvedValueOnce('done');
    await expect(withReauth(call)).resolves.toBe('done');
    expect(handler).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('gives up when the person cancels the password prompt', async () => {
    setReauthHandler(vi.fn().mockResolvedValue(false));
    const call = vi.fn().mockRejectedValue(new ApiError('Confirm your password', 403, 'REAUTH_REQUIRED'));
    await expect(withReauth(call)).rejects.toMatchObject({ code: 'REAUTH_REQUIRED' });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('never retries other errors', async () => {
    const handler = vi.fn();
    setReauthHandler(handler);
    const call = vi.fn().mockRejectedValue(new ApiError('Nope', 403, 'FORBIDDEN'));
    await expect(withReauth(call)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('Telebirr payment submission rules', () => {
  const base = { reference: 'CHK1A2B3C4', senderPhone: '0912345678', amount: 250, transactionDate: new Date().toISOString().slice(0, 16), note: '' };

  it('accepts a normal submission, tolerating spaces and dashes in the reference', () => {
    expect(paymentSchema.safeParse(base).success).toBe(true);
    expect(paymentSchema.safeParse({ ...base, reference: 'chk-1a2b 3c4' }).success).toBe(true);
  });

  it('rejects future-dated transfers, bad phones and junk references', () => {
    expect(paymentSchema.safeParse({ ...base, transactionDate: new Date(Date.now() + 86_400_000).toISOString() }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...base, senderPhone: '12' }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...base, reference: '<script>' }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...base, amount: 0 }).success).toBe(false);
  });
});

describe('admin permission gate', () => {
  it('hides the area from people without the permission', () => {
    perms = ['payments.read'];
    render(<Gate any={['refunds.read']}><p>refund queue</p></Gate>);
    expect(screen.queryByText('refund queue')).not.toBeInTheDocument();
    expect(screen.getByText('You do not have access to this area')).toBeInTheDocument();
  });

  it('shows the area when any listed permission is held', () => {
    perms = ['refunds.read'];
    render(<Gate any={['refunds.read', 'refunds.approve']}><p>refund queue</p></Gate>);
    expect(screen.getByText('refund queue')).toBeInTheDocument();
  });
});

describe('money and status formatting', () => {
  it('formats decimal strings from the API as birr', () => {
    expect(etb('3100')).toBe('3,100 ETB');
    expect(etb('250.5')).toBe('250.5 ETB');
    expect(etb(null)).toBe('—');
  });

  it('labels the same status differently per workflow', () => {
    expect(statusInfo('APPROVED', 'payment').label).toBe('Verified');
    expect(statusInfo('APPROVED', 'refund').label).toBe('Approved · awaiting transfer');
    expect(statusInfo('PENDING_VERIFICATION').tone).toBe('marigold');
  });
});
