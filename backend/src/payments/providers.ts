import { PaymentProvider } from '@prisma/client';

/**
 * Payment providers are pluggable. Each one declares how a payment is proven and verified.
 *
 * Today only TELEBIRR_MANUAL exists: the customer transfers money in the Telebirr app and submits the
 * transaction reference; a finance officer checks it against Mella's Telebirr statement by hand.
 * There is deliberately NO automatic verification: submitting a reference never approves anything.
 *
 * To add a gateway later (Chapa, Telebirr API, …): add a value to the PaymentProvider enum, implement
 * this interface (with `verification: 'automatic'` and a webhook/polling verifier that moves the
 * payment to APPROVED through PaymentsService.recordDecision), and register it below. Payment
 * records, statuses, refunds and the audit trail stay exactly as they are.
 */
export interface PaymentProviderAdapter {
  id: PaymentProvider;
  label: string;
  verification: 'manual' | 'automatic';
  /** Canonical form used for storage and duplicate detection. */
  normalizeReference(raw: string): string;
  /** Format check only — proves nothing about whether the money arrived. */
  isPlausibleReference(ref: string): boolean;
}

export const TelebirrManual: PaymentProviderAdapter = {
  id: 'TELEBIRR_MANUAL',
  label: 'Telebirr (manual verification)',
  verification: 'manual',
  normalizeReference: (raw) => raw.trim().replace(/[\s-]/g, '').toUpperCase(),
  // Telebirr transaction numbers are short alphanumeric codes such as "CHK1A2B3C4".
  isPlausibleReference: (ref) => /^[A-Z0-9]{8,20}$/.test(ref) && /[A-Z]/.test(ref) && /\d/.test(ref),
};

const REGISTRY = new Map<PaymentProvider, PaymentProviderAdapter>([[TelebirrManual.id, TelebirrManual]]);

export function provider(id: PaymentProvider = 'TELEBIRR_MANUAL'): PaymentProviderAdapter {
  const p = REGISTRY.get(id);
  if (!p) throw new Error(`Payment provider ${id} is not registered`);
  return p;
}

export const RISK_FLAGS = {
  AMOUNT_MISMATCH: 'Submitted amount differs from the amount due',
  SENDER_NOT_ACCOUNT_PHONE: 'Paid from a phone number other than the account’s',
  SHARED_SENDER_PHONE: 'The sender phone was also used by another customer',
  OLD_TRANSACTION: 'The transfer date is older than usual',
  BEFORE_REGISTRATION: 'The transfer is dated before the registration was made',
  REPEATED_REJECTIONS: 'This customer had several payments rejected recently',
  UNUSUAL_REFERENCE: 'The reference does not look like a Telebirr transaction number',
  RESUBMITTED: 'Details were changed after an information request',
} as const;
export type RiskFlag = keyof typeof RISK_FLAGS;
