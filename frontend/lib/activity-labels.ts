/** Plain-language labels for the account activity feed. */
const LABELS: Record<string, string> = {
  REGISTERED: 'Account created',
  LOGIN_SUCCEEDED: 'Signed in',
  LOGIN_FAILED: 'Failed sign-in attempt',
  LOGOUT: 'Signed out',
  TOKEN_REUSE_DETECTED: 'A device was signed out for safety',
  PASSWORD_CHANGED: 'Password changed',
  EMAIL_CHANGED: 'Email address changed',
  PHONE_CHANGED: 'Phone number changed',
  TELEGRAM_CHANGED: 'Telegram username updated',
  PROFILE_UPDATED: 'Profile updated',
  AVATAR_UPDATED: 'Profile picture updated',
  AVATAR_REMOVED: 'Profile picture removed',
  SESSION_REVOKED: 'A device was signed out',
  OTHER_SESSIONS_REVOKED: 'Other devices were signed out',
  ACCOUNT_LOCKED: 'Sign-in paused after failed attempts',
  AUCTION_REGISTERED: 'Registered for an auction',
  AUCTION_REGISTRATION_WITHDRAWN: 'Withdrew from an auction',
  PAYMENT_SUBMITTED: 'Submitted a Telebirr payment',
  PAYMENT_UPDATED: 'Updated payment details',
  BID_PLACED: 'Placed a bid',
  REFUND_REQUESTED: 'Requested a refund',
  DISPUTE_OPENED: 'Reported a bidding problem',
};

export const activityLabel = (action: string) => LABELS[action] ?? action.replace(/_/g, ' ').toLowerCase();

export const SECURITY_ACTIONS = new Set([
  'LOGIN_FAILED', 'TOKEN_REUSE_DETECTED', 'PASSWORD_CHANGED', 'EMAIL_CHANGED', 'PHONE_CHANGED',
  'SESSION_REVOKED', 'OTHER_SESSIONS_REVOKED', 'ACCOUNT_LOCKED',
]);
