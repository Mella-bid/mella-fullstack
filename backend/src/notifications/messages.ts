/**
 * Every notification Mella sends, by key.
 *
 * A notification is stored with its key and values (`messageKey`, `messageParams`) so the web app can show it
 * in whatever language the person reads in (frontend/messages/<lang>.json → "notifications.<key>").
 * The English text is stored too, as the fallback for clients that do not know a key.
 *
 * Keep keys and placeholders in step with frontend/messages/en.json.
 * Free text written by staff (reasons, notes, answers) is passed through as a value, untranslated.
 */
type Params = Record<string, string | number | null | undefined>;
type Message = (p: Params) => { title: string; body: string };

const PRIORITY: Record<string, string> = { LOW: 'low', MEDIUM: 'medium', HIGH: 'high', URGENT: 'urgent' };
const APPROVAL: Record<string, string> = { AUCTION_CANCEL: 'auction cancellation', BID_VOID: 'bid void', PAYMENT_REOPEN: 'payment reopening' };

export const MESSAGES = {
  // accounts & security
  'account.welcome': () => ({ title: 'Welcome to Mella', body: 'Your account is ready. Complete your profile and add a photo so we can recognise you.' }),
  'account.locked': (p) => ({ title: 'Sign-in temporarily blocked', body: `There were ${p.attempts} failed sign-in attempts. Sign-in is paused for ${p.minutes} minutes.` }),
  'account.tokenReuse': () => ({ title: 'A signed-in device was removed', body: 'We detected an old sign-in token being reused, so we signed that device out for your safety. If this was not you, change your password.' }),
  'account.emailChanged': (p) => ({ title: 'Email address changed', body: `Your sign-in email is now ${p.email}. If you did not do this, change your password right away.` }),
  'account.phoneChanged': (p) => ({ title: 'Phone number changed', body: `Your phone number is now ${p.phone}. If you did not do this, change your password right away.` }),
  'account.passwordChanged': () => ({ title: 'Password changed', body: 'Your password was changed.' }),
  'account.passwordChangedOthers': (p) => ({ title: 'Password changed', body: `Your password was changed and ${p.count} other ${p.count === 1 ? 'device was' : 'devices were'} signed out.` }),
  'account.reactivated': (p) => ({ title: 'Your account is active again', body: String(p.reason ?? '') }),
  'account.suspended': (p) => ({ title: 'Your account was suspended', body: String(p.reason ?? '') }),

  // staff & access
  'staff.welcome': () => ({ title: 'Welcome to the Mella team', body: 'Your staff account is ready. Set a new password the first time you sign in.' }),
  'staff.roleGranted': (p) => ({ title: 'Your access changed', body: `You were given the ${p.role} role.` }),
  'staff.permissionGranted': (p) => ({ title: 'Your access changed', body: `You were granted: ${p.permission}${p.linked ? ` (together with ${p.linked})` : ''}.` }),
  'staff.permissionRemoved': (p) => ({ title: 'Your access changed', body: `This was removed from your access: ${p.permission}.` }),
  'staff.departmentsJoined': (p) => ({ title: 'Your departments changed', body: `You joined ${p.joined}. Your individual permissions are unchanged.` }),
  'staff.departmentsLeft': (p) => ({ title: 'Your departments changed', body: `You left ${p.left}. Your individual permissions are unchanged.` }),
  'staff.departmentsJoinedLeft': (p) => ({ title: 'Your departments changed', body: `You joined ${p.joined} and left ${p.left}. Your individual permissions are unchanged.` }),
  'staff.departmentRemoved': (p) => ({ title: 'A department was removed', body: `${p.department} was deleted. Your individual permissions are unchanged.` }),
  'staff.departmentAdded': (p) => ({ title: `You joined ${p.department}`, body: `You were added to ${p.department} as ${p.position === 'HEAD' ? 'department head' : 'a member'}.` }),
  'staff.requestApproved': (p) => ({ title: 'Request approved', body: `Your ${APPROVAL[String(p.type)] ?? 'approval'} request was approved and carried out${p.note ? `: ${p.note}` : '.'}` }),
  'staff.requestRejected': (p) => ({ title: 'Request rejected', body: `Your ${APPROVAL[String(p.type)] ?? 'approval'} request was rejected${p.note ? `: ${p.note}` : '.'}` }),
  'staff.taskNew': (p) => ({ title: 'New task for you', body: `${p.task} (${PRIORITY[String(p.priority)] ?? p.priority} priority${p.due && p.due !== 'none' ? `, due ${p.due}` : ''})` }),
  'staff.taskAssigned': (p) => ({ title: 'A task was assigned to you', body: String(p.task ?? '') }),
  'staff.paymentAssigned': (p) => ({ title: 'Payment assigned to you', body: `Please verify Telebirr transaction ${p.reference}.` }),

  // auctions
  'auction.registeredFree': (p) => ({ title: `Registered for “${p.title}”`, body: 'Entry is free. You can bid as soon as bidding opens.' }),
  'auction.registeredFreeReview': (p) => ({ title: `Registered for “${p.title}”`, body: 'Entry is free. We will confirm your bidding eligibility shortly.' }),
  'auction.registeredPay': (p) => ({ title: `Registered for “${p.title}”`, body: `Pay the ${p.fee} ETB registration fee through Telebirr and submit the transaction number to complete your registration.` }),
  'auction.outbid': (p) => ({ title: `You were outbid on “${p.title}”`, body: `The highest bid is now ${p.amount} ETB.` }),
  'auction.eligible': (p) => ({ title: 'You can bid now', body: `Your registration for “${p.title}” is approved. You can bid as soon as bidding opens.` }),
  'auction.notEligible': (p) => ({ title: 'Registration not approved', body: `Your registration for “${p.title}” was not approved: ${p.note}. Your verified fee will be refunded.` }),
  'auction.bidVoided': (p) => ({ title: 'A bid of yours was voided', body: `Your bid of ${p.amount} ETB on “${p.title}” was voided after review: ${p.reason}` }),
  'auction.won': (p) => ({ title: `You won “${p.title}”`, body: `Your bid of ${p.amount} ETB is the winning bid. Open the auction in your dashboard for the payment steps.` }),
  'auction.lost': (p) => ({ title: `“${p.title}” has ended`, body: 'Thank you for bidding. Another bidder won this auction.' }),
  'auction.cancelled': (p) => ({ title: `“${p.title}” was cancelled`, body: 'This auction will not go ahead. Any verified registration fee will be refunded to you through Telebirr; you can follow it under Refunds.' }),
  'auction.disputeResolved': (p) => ({ title: `Your dispute about “${p.title}” was resolved`, body: String(p.resolution ?? '') }),
  'auction.disputeClosed': (p) => ({ title: `Your dispute about “${p.title}” was closed`, body: String(p.resolution ?? '') }),

  // payments
  'payment.received': (p) => ({ title: 'Payment received for checking', body: `We received transaction ${p.reference}. Our finance team will verify it against Telebirr — submitting a number does not confirm the payment by itself.` }),
  'payment.verified': (p) => ({ title: 'Payment verified', body: `Your Telebirr payment ${p.reference} was verified.` }),
  'payment.verifiedCancelled': (p) => ({ title: 'Payment verified', body: `Your Telebirr payment ${p.reference} was verified. The auction was cancelled, so a refund has been opened for you.` }),
  'payment.verifiedBid': (p) => ({ title: 'Payment verified', body: `Your Telebirr payment ${p.reference} was verified. You can bid as soon as bidding opens.` }),
  'payment.verifiedReview': (p) => ({ title: 'Payment verified', body: `Your Telebirr payment ${p.reference} was verified. Your bidding eligibility is now being reviewed.` }),
  'payment.rejected': (p) => ({ title: 'Payment could not be verified', body: `We could not verify Telebirr transaction ${p.reference}: ${p.note}` }),
  'payment.infoRequested': (p) => ({ title: 'We need more information about your payment', body: String(p.message ?? '') }),
  'payment.reopened': (p) => ({ title: 'Your payment is being checked again', body: `Transaction ${p.reference} is being re-verified by our finance team.` }),

  // refunds
  'refund.openedSystem': (p) => ({ title: 'A refund was opened for you', body: `${p.reason}. We will transfer ${p.amount} ETB back to ${p.phone} through Telebirr after it is approved.` }),
  'refund.openedStaff': (p) => ({ title: 'A refund was opened for you', body: `Our team opened a refund for transaction ${p.reference}.` }),
  'refund.approved': (p) => ({ title: 'Refund approved', body: `A refund of ${p.amount} ETB was approved. Our finance team will send it to ${p.phone} through Telebirr.` }),
  'refund.rejected': (p) => ({ title: 'Refund not approved', body: String(p.reason ?? '') }),
  'refund.sent': (p) => ({ title: 'Refund sent', body: `We sent ${p.amount} ETB to ${p.phone} through Telebirr (reference ${p.reference}).` }),
} satisfies Record<string, Message>;

export type MessageKey = keyof typeof MESSAGES;

/**
 * The fields to store for a notification: `{ ...notice('payment.verified', { reference }) }`.
 * Values are kept as plain strings/numbers so they can be inserted into any language's text.
 */
export function notice(key: MessageKey, params: Params = {}) {
  // Every value is kept (empty as ''), so a translation never misses an argument.
  const clean = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, v ?? '']));
  const { title, body } = (MESSAGES[key] as Message)(clean);
  return { title, body, messageKey: key, messageParams: clean };
}
