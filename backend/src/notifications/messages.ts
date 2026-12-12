import type { Language } from '../common/validators';

/**
 * Everything Mella tells customers, in every language.
 *
 * A notification is stored with its key and values, so it can be shown in the language the person reads
 * now, in the app and on Telegram. The English text is stored too, for anything without a key.
 * Free text written by staff (reasons, notes, answers) is passed through as it was written.
 */
type Text = readonly [title: string, body: string];
type Params = Record<string, string | number | null | undefined>;

export const MESSAGES = {
  // accounts & security
  'account.welcome': {
    en: ['Welcome to Mella', 'Your account is ready. Complete your profile and add a photo so we can recognise you.'],
    am: ['እንኳን ወደ መላ በደህና መጡ', 'መለያዎ ዝግጁ ነው። እንድናውቅዎ መገለጫዎን ያጠናቅቁ እና ፎቶ ያክሉ።'],
  },
  'account.locked': {
    en: ['Sign-in temporarily blocked', 'There were {attempts} failed sign-in attempts. Sign-in is paused for {minutes} minutes.'],
    am: ['መግባት ለጊዜው ታግዷል', '{attempts} ያልተሳኩ የመግቢያ ሙከራዎች ተደርገዋል። መግባት ለ{minutes} ደቂቃዎች ታግዷል።'],
  },
  'account.lockedDevice': {
    en: ['Failed sign-ins on your account', 'Someone entered a wrong password {attempts} times from one device. That device is blocked for {minutes} minutes. You can still sign in as usual. If this was not you, change your password.'],
    am: ['ያልተሳኩ የመግቢያ ሙከራዎች', 'አንድ ሰው ከአንድ መሣሪያ {attempts} ጊዜ የተሳሳተ የይለፍ ቃል አስገብቷል። ያ መሣሪያ ለ{minutes} ደቂቃዎች ታግዷል። እርስዎ እንደተለመደው መግባት ይችላሉ። እርስዎ ካልሆኑ የይለፍ ቃልዎን ይቀይሩ።'],
  },
  'account.tokenReuse': {
    en: ['A signed-in device was removed', 'We detected an old sign-in token being reused, so we signed that device out for your safety. If this was not you, change your password.'],
    am: ['አንድ መሣሪያ ከመለያዎ ወጥቷል', 'አሮጌ የመግቢያ መረጃ እንደገና ጥቅም ላይ ስለዋለ ለደህንነትዎ ሲባል ያንን መሣሪያ አስወጥተናል። እርስዎ ካልሆኑ የይለፍ ቃልዎን ይቀይሩ።'],
  },
  'account.emailChanged': {
    en: ['Email address changed', 'Your sign-in email is now {email}. If you did not do this, change your password right away.'],
    am: ['የኢሜይል አድራሻ ተቀይሯል', 'የመግቢያ ኢሜይልዎ አሁን {email} ነው። ይህን ያደረጉት እርስዎ ካልሆኑ ወዲያውኑ የይለፍ ቃልዎን ይቀይሩ።'],
  },
  'account.phoneChanged': {
    en: ['Phone number changed', 'Your phone number is now {phone}. If you did not do this, change your password right away.'],
    am: ['ስልክ ቁጥር ተቀይሯል', 'ስልክ ቁጥርዎ አሁን {phone} ነው። ይህን ያደረጉት እርስዎ ካልሆኑ ወዲያውኑ የይለፍ ቃልዎን ይቀይሩ።'],
  },
  'account.passwordChanged': {
    en: ['Password changed', 'Your password was changed.'],
    am: ['የይለፍ ቃል ተቀይሯል', 'የይለፍ ቃልዎ ተቀይሯል።'],
  },
  'account.passwordChangedOthers': {
    en: ['Password changed', 'Your password was changed and your other devices were signed out.'],
    am: ['የይለፍ ቃል ተቀይሯል', 'የይለፍ ቃልዎ ተቀይሯል፤ ሌሎች መሣሪያዎችዎም ከመለያዎ ወጥተዋል።'],
  },
  'account.passwordReset': {
    en: ['Password reset', 'Your password was reset with a one-time code, and all devices were signed out.'],
    am: ['የይለፍ ቃል ተቀይሯል', 'የይለፍ ቃልዎ በአንድ ጊዜ ኮድ ተቀይሯል፤ ሁሉም መሣሪያዎች ከመለያዎ ወጥተዋል።'],
  },
  'account.telegramLinked': {
    en: ['Telegram linked', 'Your Telegram account {username} is now linked to Mella. If this was not you, unlink it in Settings and change your password.'],
    am: ['ቴሌግራም ተገናኝቷል', 'የቴሌግራም መለያዎ {username} አሁን ከመላ ጋር ተገናኝቷል። እርስዎ ካልሆኑ በቅንብሮች ውስጥ ያቋርጡት እና የይለፍ ቃልዎን ይቀይሩ።'],
  },
  'account.reactivated': { en: ['Your account is active again', '{reason}'], am: ['መለያዎ እንደገና ንቁ ሆኗል', '{reason}'] },
  'account.suspended': { en: ['Your account was suspended', '{reason}'], am: ['መለያዎ ታግዷል', '{reason}'] },

  // auctions
  'auction.new': {
    en: ['New auction: {title}', 'Registration is open. The starting bid is {amount} ETB.'],
    am: ['አዲስ ጨረታ፦ {title}', 'ምዝገባ ተከፍቷል። የመነሻ ዋጋው {amount} ብር ነው።'],
  },
  'auction.open': {
    en: ['Bidding is open on “{title}”', 'The starting bid is {amount} ETB.'],
    am: ['የ«{title}» ጨረታ ተከፍቷል', 'የመነሻ ዋጋው {amount} ብር ነው።'],
  },
  'auction.closing': {
    en: ['“{title}” closes in {minutes} minutes', 'The highest bid is {amount} ETB.'],
    am: ['«{title}» በ{minutes} ደቂቃ ውስጥ ይዘጋል', 'ከፍተኛው ዋጋ {amount} ብር ነው።'],
  },
  'auction.closingNoBids': {
    en: ['“{title}” closes in {minutes} minutes', 'There are no bids yet.'],
    am: ['«{title}» በ{minutes} ደቂቃ ውስጥ ይዘጋል', 'እስካሁን ምንም ዋጋ አልቀረበም።'],
  },
  'auction.registeredFree': {
    en: ['Registered for “{title}”', 'Entry is free. You can bid as soon as bidding opens.'],
    am: ['ለ«{title}» ተመዝግበዋል', 'መግቢያው ነፃ ነው። ጨረታው እንደተከፈተ መጫረት ይችላሉ።'],
  },
  'auction.registeredFreeReview': {
    en: ['Registered for “{title}”', 'Entry is free. We will confirm your bidding eligibility shortly.'],
    am: ['ለ«{title}» ተመዝግበዋል', 'መግቢያው ነፃ ነው። የመጫረት ብቁነትዎን በቅርቡ እናረጋግጣለን።'],
  },
  'auction.registeredPay': {
    en: ['Registered for “{title}”', 'Pay the {fee} ETB registration fee through Telebirr and submit the transaction number to complete your registration.'],
    am: ['ለ«{title}» ተመዝግበዋል', 'ምዝገባዎን ለማጠናቀቅ የ{fee} ብር የምዝገባ ክፍያውን በቴሌብር ይክፈሉ እና የግብይት ቁጥሩን ያስገቡ።'],
  },
  'auction.outbid': {
    en: ['You were outbid on “{title}”', 'The highest bid is now {amount} ETB.'],
    am: ['በ«{title}» ላይ ከእርስዎ የበለጠ ዋጋ ቀርቧል', 'ከፍተኛው ዋጋ አሁን {amount} ብር ነው።'],
  },
  'auction.eligible': {
    en: ['You can bid now', 'Your registration for “{title}” is approved. You can bid as soon as bidding opens.'],
    am: ['አሁን መጫረት ይችላሉ', 'ለ«{title}» ያደረጉት ምዝገባ ጸድቋል። ጨረታው እንደተከፈተ መጫረት ይችላሉ።'],
  },
  'auction.notEligible': {
    en: ['Registration not approved', 'Your registration for “{title}” was not approved: {note}. Your verified fee will be refunded.'],
    am: ['ምዝገባው አልጸደቀም', 'ለ«{title}» ያደረጉት ምዝገባ አልጸደቀም፦ {note}። የተረጋገጠ ክፍያዎ ይመለስልዎታል።'],
  },
  'auction.bidVoided': {
    en: ['A bid of yours was voided', 'Your bid of {amount} ETB on “{title}” was voided after review: {reason}'],
    am: ['ያቀረቡት ዋጋ ውድቅ ተደርጓል', 'በ«{title}» ላይ ያቀረቡት የ{amount} ብር ዋጋ ከግምገማ በኋላ ውድቅ ተደርጓል፦ {reason}'],
  },
  'auction.won': {
    en: ['You won “{title}”', 'Your bid of {amount} ETB is the winning bid. Open the auction in your dashboard for the payment steps.'],
    am: ['«{title}»ን አሸንፈዋል', 'ያቀረቡት {amount} ብር አሸናፊው ዋጋ ነው። ለክፍያ ደረጃዎቹ ጨረታውን በገጽዎ ውስጥ ይክፈቱ።'],
  },
  'auction.lost': {
    en: ['“{title}” has ended', 'Thank you for bidding. Another bidder won this auction.'],
    am: ['«{title}» አብቅቷል', 'ስለተጫረቱ እናመሰግናለን። ይህን ጨረታ ሌላ ተጫራች አሸንፏል።'],
  },
  'auction.cancelled': {
    en: ['“{title}” was cancelled', 'This auction will not go ahead. Any verified registration fee will be refunded to you through Telebirr; you can follow it under Refunds.'],
    am: ['«{title}» ተሰርዟል', 'ይህ ጨረታ አይካሄድም። የተረጋገጠ የምዝገባ ክፍያ ካለዎት በቴሌብር ይመለስልዎታል፤ በ«ተመላሾች» ስር ሊከታተሉት ይችላሉ።'],
  },
  'auction.disputeResolved': { en: ['Your dispute about “{title}” was resolved', '{resolution}'], am: ['ስለ «{title}» ያቀረቡት ቅሬታ ተፈትቷል', '{resolution}'] },
  'auction.disputeClosed': { en: ['Your dispute about “{title}” was closed', '{resolution}'], am: ['ስለ «{title}» ያቀረቡት ቅሬታ ተዘግቷል', '{resolution}'] },

  // payments
  'payment.received': {
    en: ['Payment received for checking', 'We received transaction {reference}. Our finance team will verify it against Telebirr — submitting a number does not confirm the payment by itself.'],
    am: ['ክፍያው ለማረጋገጫ ደርሶናል', 'ግብይት {reference} ደርሶናል። የፋይናንስ ቡድናችን ከቴሌብር ጋር አመሳክሮ ያረጋግጠዋል፤ ቁጥሩን ማስገባት ብቻውን ክፍያውን አያረጋግጥም።'],
  },
  'payment.verified': {
    en: ['Payment verified', 'Your Telebirr payment {reference} was verified.'],
    am: ['ክፍያው ተረጋግጧል', 'የቴሌብር ክፍያዎ {reference} ተረጋግጧል።'],
  },
  'payment.verifiedCancelled': {
    en: ['Payment verified', 'Your Telebirr payment {reference} was verified. The auction was cancelled, so a refund has been opened for you.'],
    am: ['ክፍያው ተረጋግጧል', 'የቴሌብር ክፍያዎ {reference} ተረጋግጧል። ጨረታው ስለተሰረዘ ተመላሽ ተከፍቶልዎታል።'],
  },
  'payment.verifiedEnded': {
    en: ['Payment verified', 'Your Telebirr payment {reference} was verified, but bidding on this auction had already ended, so a refund has been opened for you.'],
    am: ['ክፍያው ተረጋግጧል', 'የቴሌብር ክፍያዎ {reference} ተረጋግጧል፤ ሆኖም የዚህ ጨረታ ጫረታ ቀድሞ ስለተጠናቀቀ ተመላሽ ተከፍቶልዎታል።'],
  },
  'payment.verifiedBid': {
    en: ['Payment verified', 'Your Telebirr payment {reference} was verified. You can bid as soon as bidding opens.'],
    am: ['ክፍያው ተረጋግጧል', 'የቴሌብር ክፍያዎ {reference} ተረጋግጧል። ጨረታው እንደተከፈተ መጫረት ይችላሉ።'],
  },
  'payment.verifiedReview': {
    en: ['Payment verified', 'Your Telebirr payment {reference} was verified. Your bidding eligibility is now being reviewed.'],
    am: ['ክፍያው ተረጋግጧል', 'የቴሌብር ክፍያዎ {reference} ተረጋግጧል። የመጫረት ብቁነትዎ አሁን እየተገመገመ ነው።'],
  },
  'payment.chapaVerified': {
    en: ['Payment confirmed', 'Your online payment {reference} was confirmed by Chapa.'],
    am: ['ክፍያው ተረጋግጧል', 'የኦንላይን ክፍያዎ {reference} በቻፓ ተረጋግጧል።'],
  },
  'payment.chapaVerifiedCancelled': {
    en: ['Payment confirmed', 'Your online payment {reference} was confirmed. The auction was cancelled, so a refund has been opened for you.'],
    am: ['ክፍያው ተረጋግጧል', 'የኦንላይን ክፍያዎ {reference} ተረጋግጧል። ጨረታው ስለተሰረዘ ተመላሽ ተከፍቶልዎታል።'],
  },
  'payment.chapaVerifiedEnded': {
    en: ['Payment confirmed', 'Your online payment {reference} was confirmed, but bidding on this auction had already ended, so a refund has been opened for you.'],
    am: ['ክፍያው ተረጋግጧል', 'የኦንላይን ክፍያዎ {reference} ተረጋግጧል፤ ሆኖም የዚህ ጨረታ ጫረታ ቀድሞ ስለተጠናቀቀ ተመላሽ ተከፍቶልዎታል።'],
  },
  'payment.chapaVerifiedBid': {
    en: ['Payment confirmed', 'Your online payment {reference} was confirmed. You can bid as soon as bidding opens.'],
    am: ['ክፍያው ተረጋግጧል', 'የኦንላይን ክፍያዎ {reference} ተረጋግጧል። ጨረታው እንደተከፈተ መጫረት ይችላሉ።'],
  },
  'payment.chapaVerifiedReview': {
    en: ['Payment confirmed', 'Your online payment {reference} was confirmed. Your bidding eligibility is now being reviewed.'],
    am: ['ክፍያው ተረጋግጧል', 'የኦንላይን ክፍያዎ {reference} ተረጋግጧል። የመጫረት ብቁነትዎ አሁን እየተገመገመ ነው።'],
  },
  'payment.chapaHeld': {
    en: ['Payment received, being checked', 'We received your online payment {reference}. Our finance team needs to check it before it counts. We will let you know.'],
    am: ['ክፍያው ደርሷል፤ እየተመረመረ ነው', 'የኦንላይን ክፍያዎ {reference} ደርሶናል። ከመቆጠሩ በፊት የፋይናንስ ቡድናችን ማረጋገጥ አለበት። ውጤቱን እናሳውቅዎታለን።'],
  },
  'payment.rejected': {
    en: ['Payment could not be verified', 'We could not verify Telebirr transaction {reference}: {note}'],
    am: ['ክፍያውን ማረጋገጥ አልተቻለም', 'የቴሌብር ግብይት {reference}ን ማረጋገጥ አልቻልንም፦ {note}'],
  },
  'payment.infoRequested': { en: ['We need more information about your payment', '{message}'], am: ['ስለ ክፍያዎ ተጨማሪ መረጃ ያስፈልገናል', '{message}'] },
  'payment.reopened': {
    en: ['Your payment is being checked again', 'Transaction {reference} is being re-verified by our finance team.'],
    am: ['ክፍያዎ እንደገና እየተመረመረ ነው', 'ግብይት {reference} በፋይናንስ ቡድናችን እንደገና እየተረጋገጠ ነው።'],
  },

  // refunds
  'refund.openedSystem': {
    en: ['A refund was opened for you', '{reason}. We will transfer {amount} ETB back to {phone} through Telebirr after it is approved.'],
    // The system writes the reason in English; it is shown with the refund itself.
    am: ['ተመላሽ ተከፍቶልዎታል', 'ከጸደቀ በኋላ {amount} ብር በቴሌብር ወደ {phone} እንመልሳለን።'],
  },
  'refund.openedSystemChapa': {
    en: ['A refund was opened for you', '{reason}. After it is approved, we will return {amount} ETB through Chapa to the account or wallet you paid from.'],
    am: ['ተመላሽ ተከፍቶልዎታል', 'ከጸደቀ በኋላ {amount} ብር በቻፓ በኩል ወደከፈሉበት አካውንት ወይም ዋሌት እንመልሳለን።'],
  },
  // A cancelled auction's refunds are approved with the cancellation: no waiting for approval.
  'refund.cancelledChapa': {
    en: ['Your fee is being refunded', '{reason}. We are returning {amount} ETB through Chapa to the account or wallet you paid from. We will let you know when it is sent.'],
    am: ['ክፍያዎ እየተመለሰ ነው', '{amount} ብር በቻፓ በኩል ወደከፈሉበት አካውንት ወይም ዋሌት እየመለስን ነው። ሲላክ እናሳውቅዎታለን።'],
  },
  'refund.cancelledChapaFee': {
    en: ['Your fee is being refunded', '{reason}. We are returning {amount} ETB through Chapa to the account or wallet you paid from. Chapa does not return its transaction fee ({fee} ETB). We will let you know when it is sent.'],
    am: ['ክፍያዎ እየተመለሰ ነው', '{amount} ብር በቻፓ በኩል ወደከፈሉበት አካውንት ወይም ዋሌት እየመለስን ነው። ቻፓ የግብይት ክፍያውን ({fee} ብር) አይመልስም። ሲላክ እናሳውቅዎታለን።'],
  },
  'refund.cancelledTelebirr': {
    en: ['Your fee is being refunded', '{reason}. Our finance team will send {amount} ETB back to {phone} through Telebirr.'],
    am: ['ክፍያዎ እየተመለሰ ነው', 'የፋይናንስ ቡድናችን {amount} ብር በቴሌብር ወደ {phone} ይመልሳል።'],
  },
  'refund.openedStaff': {
    en: ['A refund was opened for you', 'Our team opened a refund for transaction {reference}.'],
    am: ['ተመላሽ ተከፍቶልዎታል', 'ቡድናችን ለግብይት {reference} ተመላሽ ከፍቷል።'],
  },
  'refund.approved': {
    en: ['Refund approved', 'A refund of {amount} ETB was approved. Our finance team will send it to {phone} through Telebirr.'],
    am: ['ተመላሹ ጸድቋል', 'የ{amount} ብር ተመላሽ ጸድቋል። የፋይናንስ ቡድናችን በቴሌብር ወደ {phone} ይልከዋል።'],
  },
  'refund.approvedChapa': {
    en: ['Refund approved', 'A refund of {amount} ETB was approved. We will return it through Chapa to the account or wallet you paid from.'],
    am: ['ተመላሹ ጸድቋል', 'የ{amount} ብር ተመላሽ ጸድቋል። በቻፓ በኩል ወደከፈሉበት አካውንት ወይም ዋሌት እንመልሰዋለን።'],
  },
  'refund.rejected': { en: ['Refund not approved', '{reason}'], am: ['ተመላሹ አልጸደቀም', '{reason}'] },
  'refund.sent': {
    en: ['Refund sent', 'We sent {amount} ETB to {phone} through Telebirr (reference {reference}).'],
    am: ['ተመላሹ ተልኳል', '{amount} ብር በቴሌብር ወደ {phone} ልከናል (ማጣቀሻ {reference})።'],
  },
  'refund.sentChapa': {
    en: ['Refund sent', 'We returned {amount} ETB through Chapa to the account or wallet you paid from (reference {reference}). Depending on your bank or wallet, it can take a few days to show.'],
    am: ['ተመላሹ ተልኳል', '{amount} ብር በቻፓ በኩል ወደከፈሉበት አካውንት ወይም ዋሌት መልሰናል (ማጣቀሻ {reference})። እንደ ባንክዎ ወይም ዋሌትዎ ለመታየት ጥቂት ቀናት ሊወስድ ይችላል።'],
  },
} satisfies Record<string, Record<Language, Text>>;

export type MessageKey = keyof typeof MESSAGES;

const fill = (text: string, values: Record<string, unknown>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));

/** The fields to store for a notification: `{ ...notice('payment.verified', { reference }) }`. */
export function notice(key: MessageKey, params: Params = {}) {
  const messageParams = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, v ?? '']));
  const [title, body] = MESSAGES[key].en;
  return { title: fill(title, messageParams), body: fill(body, messageParams), messageKey: key as string, messageParams };
}

/** A stored notification in the reader's language. Older ones, and staff ones, keep the text saved with them. */
export function noticeText(n: { title: string; body: string; messageKey: string | null; messageParams: unknown }, lang: Language): { title: string; body: string } {
  const text = n.messageKey ? MESSAGES[n.messageKey as MessageKey]?.[lang] : undefined;
  if (lang === 'en' || !text) return { title: n.title, body: n.body };
  const values = (n.messageParams ?? {}) as Record<string, unknown>;
  return { title: fill(text[0], values), body: fill(text[1], values) };
}
