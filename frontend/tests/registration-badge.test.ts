import { describe, expect, it } from 'vitest';
import { registrationBadgeStatus } from '@/lib/format';

describe('registrationBadgeStatus', () => {
  const reg = (status: string, outcome: string | null, auction: string) => ({ status, outcome, auction: { status: auction } });

  it('says Won for the winning registration', () => {
    expect(registrationBadgeStatus(reg('APPROVED', 'WON', 'COMPLETED'))).toBe('WON');
  });
  it('says Cancelled when the auction was cancelled, even if the bidder was approved', () => {
    expect(registrationBadgeStatus(reg('APPROVED', null, 'CANCELLED'))).toBe('CANCELLED');
  });
  it('says Completed for an ended auction the customer did not win', () => {
    expect(registrationBadgeStatus(reg('APPROVED', 'LOST', 'COMPLETED'))).toBe('COMPLETED');
  });
  it('keeps the registration status while the auction is still running', () => {
    expect(registrationBadgeStatus(reg('APPROVED', null, 'LIVE'))).toBe('APPROVED');
    expect(registrationBadgeStatus(reg('PENDING_PAYMENT', null, 'PUBLISHED'))).toBe('PENDING_PAYMENT');
  });
});
