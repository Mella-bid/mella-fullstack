import { api } from '@/lib/api';
import type { Page } from '@/types';
import type { Category, Dispute, MyRegistration, Payment, PaymentCategory, PublicAuction, PublicBid, Refund, Registration, Standing, TelebirrInstructions } from '@/types/admin';

/** Builds a query string, skipping empty values. */
export function qs(params: Record<string, string | number | boolean | null | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

export const auctionsService = {
  list: (q: { phase?: string; sort?: string; categoryId?: string; q?: string; page?: number; limit?: number } = {}) => api<Page<PublicAuction>>(`/auctions${qs(q)}`),
  get: (id: string) => api<PublicAuction>(`/auctions/${id}`),
  bids: (id: string) => api<PublicBid[]>(`/auctions/${id}/bids`),
  categories: () => api<Category[]>('/auctions/categories'),
  instructions: () => api<TelebirrInstructions>('/payments/instructions'),

  standing: (id: string) => api<Standing>(`/me/auctions/${id}`),
  register: (id: string) => api<Registration>(`/auctions/${id}/register`, { method: 'POST' }),
  withdraw: (id: string) => api<{ ok: true }>(`/auctions/${id}/withdraw`, { method: 'POST' }),
  bid: (id: string, amount: number) => api<{ id: string; amount: string }>(`/auctions/${id}/bids`, { method: 'POST', body: { amount } }),
  myRegistrations: () => api<MyRegistration[]>('/me/registrations'),
  myBids: () => api<{ id: string; amount: string; createdAt: string; leading: boolean; won: boolean; voided: boolean; auction: { id: string; title: string; status: string } }[]>('/me/bids'),
};

export interface PaymentSubmission {
  category: Exclude<PaymentCategory, 'OTHER'>;
  registrationId?: string;
  auctionId?: string;
  reference: string;
  senderPhone: string;
  amount: number;
  transactionDate: string;
  note?: string;
}

export interface ChapaCheckout { paymentId: string; txRef: string; checkoutUrl: string; status: string }
export interface ChapaCheck {
  paymentId: string; txRef: string; status: Payment['status']; category: PaymentCategory; amount: string; expectedAmount: string;
  paymentMethod: string | null; auction: { id: string; title: string } | null; registrationId: string | null; checkoutUrl: string | null;
  /** Why it did not go through (only for a closed attempt). `reason` is Chapa's own code or sentence. */
  failure: { kind: 'FAILED' | 'CANCELLED' | 'BLOCKED' | 'EXPIRED' | 'UNAVAILABLE'; reason: string | null } | null;
}

export const paymentsService = {
  methods: () => api<{ chapa: boolean; chapaTestMode: boolean }>('/payments/methods'),
  startChapa: (body: { category: PaymentSubmission['category']; registrationId?: string; auctionId?: string }) =>
    api<ChapaCheckout>('/me/payments/chapa', { method: 'POST', body }),
  checkChapa: (txRef: string) => api<ChapaCheck>('/me/payments/chapa/check', { method: 'POST', body: { txRef } }),
  mine: () => api<Payment[]>('/me/payments'),
  submit: (body: PaymentSubmission) => api<Payment>('/me/payments', { method: 'POST', body }),
  update: (id: string, body: { reference?: string; senderPhone?: string; amount?: number; transactionDate?: string; response: string }) =>
    api<Payment>(`/me/payments/${id}`, { method: 'PATCH', body }),
  refunds: () => api<Refund[]>('/me/refunds'),
  requestRefund: (body: { paymentId: string; originalReference: string; customerPhone?: string; destinationPhone?: string; reason: string; amount?: number }) =>
    api<Refund>('/me/refunds', { method: 'POST', body }),
  disputes: () => api<Dispute[]>('/me/disputes'),
  openDispute: (body: { auctionId: string; bidId?: string; subject: string; description: string }) => api<Dispute>('/me/disputes', { method: 'POST', body }),
};
