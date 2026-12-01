import { useTranslations } from 'next-intl';

/** Account activity actions that have a translated label in the "activity" namespace. */
const KNOWN = new Set([
  'REGISTERED', 'LOGIN_SUCCEEDED', 'LOGIN_FAILED', 'LOGOUT', 'TOKEN_REUSE_DETECTED', 'PASSWORD_CHANGED', 'EMAIL_CHANGED',
  'PHONE_CHANGED', 'TELEGRAM_CHANGED', 'PROFILE_UPDATED', 'AVATAR_UPDATED', 'AVATAR_REMOVED', 'SESSION_REVOKED',
  'OTHER_SESSIONS_REVOKED', 'ACCOUNT_LOCKED', 'AUCTION_REGISTERED', 'AUCTION_REGISTRATION_WITHDRAWN', 'PAYMENT_SUBMITTED',
  'PAYMENT_UPDATED', 'BID_PLACED', 'REFUND_REQUESTED', 'DISPUTE_OPENED',
]);

/** Plain-language labels for the account activity feed, in the reader's language. */
export function useActivityLabel() {
  const t = useTranslations('activity');
  return (action: string) => (KNOWN.has(action) ? t(action as 'REGISTERED') : action.replace(/_/g, ' ').toLowerCase());
}

export const SECURITY_ACTIONS = new Set([
  'LOGIN_FAILED', 'TOKEN_REUSE_DETECTED', 'PASSWORD_CHANGED', 'EMAIL_CHANGED', 'PHONE_CHANGED',
  'SESSION_REVOKED', 'OTHER_SESSIONS_REVOKED', 'ACCOUNT_LOCKED',
]);
