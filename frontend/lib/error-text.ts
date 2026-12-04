import { ApiError } from './api';

/**
 * Error text for API failures, in the language of the page. Kept here rather than in the message files
 * because errors are shown from event handlers and services, outside React's translation hooks.
 * English pages show the API's own message. On Amharic pages it is looked up by error code.
 */
const GENERIC = 'Something went wrong. Please try again.';

const AM: Record<string, string> = {
  generic: 'የሆነ ችግር ተፈጥሯል። እባክዎ እንደገና ይሞክሩ።',
  NETWORK: 'መላን ማግኘት አልቻልንም። ግንኙነትዎን ያረጋግጡ እና እንደገና ይሞክሩ።',
  RATE_LIMITED: 'በጣም ብዙ ጥያቄዎች ቀርበዋል። ትንሽ ቆይተው እንደገና ይሞክሩ።',
  FORBIDDEN: 'ይህን ለማድረግ ፈቃድ የለዎትም።',
  NOT_FOUND: 'የፈለጉት አልተገኘም።',
  VALIDATION_FAILED: 'ያስገቡትን መረጃ ያረጋግጡ እና እንደገና ይሞክሩ።',
  INVALID_STATE: 'ይህ አሁን ሊደረግ አይችልም። ገጹን ያድሱ እና እንደገና ይሞክሩ።',

  // Account
  INVALID_CREDENTIALS: 'ያስገቡት መረጃ ትክክል አይደለም።',
  INVALID_CURRENT_PASSWORD: 'የአሁኑ የይለፍ ቃልዎ ትክክል አይደለም።',
  ACCOUNT_LOCKED: 'በጣም ብዙ ያልተሳኩ ሙከራዎች ተደርገዋል። ከጥቂት ደቂቃዎች በኋላ እንደገና ይሞክሩ።',
  ACCOUNT_INACTIVE: 'ይህ መለያ ንቁ አይደለም። ለእርዳታ የድጋፍ ቡድኑን ያግኙ።',
  DUPLICATE_ACCOUNT: 'አንዳንድ መረጃዎች አስቀድመው ተመዝግበዋል።',
  SESSION_EXPIRED: 'የመግቢያ ጊዜዎ አብቅቷል። እባክዎ እንደገና ይግቡ።',
  UNAUTHENTICATED: 'ለመቀጠል እባክዎ ይግቡ።',
  NO_SESSION: 'እባክዎ ይግቡ።',
  REAUTH_REQUIRED: 'ለመቀጠል የይለፍ ቃልዎን ያረጋግጡ።',
  RESET_CODE_INVALID: 'ኮዱ ትክክል አይደለም ወይም ጊዜው አልፏል። ያረጋግጡት ወይም አዲስ ይጠይቁ።',
  EMAIL_CODE_INVALID: 'ኮዱ ትክክል አይደለም ወይም ጊዜው አልፏል።',
  TOO_MANY_CODES: 'በደቂቃ አንድ፣ በቀን 5 ኮድ መጠየቅ ይችላሉ። የመጨረሻውን ኮድ በኢሜይል ሳጥንዎ እና በአይፈለጌ መልእክት (spam) ማህደርዎ ይፈልጉ።',
  EMAIL_NOT_SENT: 'ኢሜይሉን መላክ አልቻልንም። ከጥቂት ደቂቃዎች በኋላ እንደገና ይሞክሩ።',
  EMAIL_NOT_CONFIGURED: 'የኢሜይል ማረጋገጫ ገና አልተዘጋጀም።',
  INVALID_IMAGE: 'JPEG፣ PNG ወይም WebP ምስል ይጠቀሙ።',
  FILE_TOO_LARGE: 'ፋይሉ በጣም ትልቅ ነው። አነስ ያለ ይምረጡ።',

  // Telegram
  TELEGRAM_NOT_LINKED: 'ከዚህ ቴሌግራም ጋር የተገናኘ የመላ መለያ የለም። አንድ ጊዜ በኢሜይልዎ ወይም በስልክዎ ይግቡ፤ ከዚያ ቴሌግራምን ያገናኙ።',
  TELEGRAM_ALREADY_LINKED: 'ይህ ቴሌግራም አስቀድሞ ከሌላ የመላ መለያ ጋር ተገናኝቷል።',
  TELEGRAM_CONTACT_INVALID: 'ከቴሌግራም የመጣውን ስልክ ቁጥር ማረጋገጥ አልቻልንም። እባክዎ ራስዎ ያስገቡት።',
  TELEGRAM_NOT_CONFIGURED: 'በቴሌግራም መግባት ገና አልተዘጋጀም።',
  TELEGRAM_SIGNIN_CUSTOMERS_ONLY: 'የሠራተኛ መለያዎች በይለፍ ቃል ብቻ ይገባሉ።',

  // Auctions
  CONTACT_NOT_VERIFIED: 'መጀመሪያ ኢሜይልዎን ያረጋግጡ። በቅንብሮች ውስጥ፣ በመገለጫ ገጽ ማድረግ ይችላሉ።',
  REGISTRATION_CLOSED: 'የዚህ ጨረታ ምዝገባ ክፍት አይደለም።',
  ALREADY_REGISTERED: 'ለዚህ ጨረታ አስቀድመው ተመዝግበዋል።',
  CANNOT_WITHDRAW: 'ከምዝገባ መውጣት የሚችሉት ክፍያ ከማስገባትዎ በፊት ብቻ ነው። ከከፈሉ በኋላ ተመላሽ ይጠይቁ።',
  STAFF_CANNOT_BID: 'የሠራተኛ መለያዎች መጫረት አይችሉም።',
  BIDDING_CLOSED: 'ጨረታው አሁን ክፍት አይደለም።',
  NOT_ELIGIBLE: 'ከመጫረትዎ በፊት ምዝገባዎ መጽደቅ አለበት።',
  ALREADY_LEADING: 'ከፍተኛው ዋጋ አስቀድሞ የእርስዎ ነው።',
  BID_TOO_LOW: 'ያቀረቡት ዋጋ ዝቅተኛ ነው። የሚፈቀደውን አነስተኛ ዋጋ ተመልክተው እንደገና ይሞክሩ።',
  BID_TOO_HIGH: 'ያቀረቡት ዋጋ ከሚፈቀደው በላይ ነው። መጠኑን ያረጋግጡ።',
  HAS_BIDS: 'ዋጋ ስላቀረቡ ይህን ማድረግ አይቻልም።',
  TOO_MANY_DISPUTES: 'ለዚህ ጨረታ አስቀድመው ያቀረቧቸው ክፍት ቅሬታዎች አሉ። ቡድናችን ያነጋግርዎታል።',

  // Payments and refunds
  PAYMENT_EXISTS: 'ክፍያዎ አስቀድሞ በመረጋገጥ ላይ ነው።',
  DUPLICATE_REFERENCE: 'ይህ የግብይት ቁጥር አስቀድሞ ጥቅም ላይ ውሏል።',
  SUBMISSION_LIMIT: 'ክፍያ ማስገባት የሚችሉበት ገደብ አልቋል። የድጋፍ ቡድኑን ያግኙ።',
  DETAILS_MISMATCH: 'ያስገቡት መረጃ ከክፍያው ጋር አይዛመድም። ያረጋግጡት።',
  NOT_WINNER: 'ለዚህ ጨረታ መክፈል የሚችለው የተረጋገጠው አሸናፊ ብቻ ነው።',
  REFUND_EXISTS: 'ለዚህ ክፍያ አስቀድሞ የተከፈተ የተመላሽ ጥያቄ አለ።',
};

/** Messages that share a code but belong to one form field. */
const AM_BY_MESSAGE: Record<string, string> = {
  'An account with this email already exists.': 'በዚህ ኢሜይል የተከፈተ መለያ አለ።',
  'An account with this phone number already exists.': 'በዚህ ስልክ ቁጥር የተከፈተ መለያ አለ።',
  'Choose a password you have not used here before.': 'ከዚህ በፊት እዚህ ያልተጠቀሙበትን የይለፍ ቃል ይምረጡ።',
  'That is already your email address.': 'ይህ አስቀድሞ የእርስዎ ኢሜይል ነው።',
  'That is already your phone number.': 'ይህ አስቀድሞ የእርስዎ ስልክ ቁጥር ነው።',
};

const isAmharic = () => typeof document !== 'undefined' && document.documentElement.lang === 'am';

/** Text for an error thrown by the API client (or anything else), in the page's language. */
export function errorText(e: unknown): string {
  if (!isAmharic()) return e instanceof ApiError ? e.message : GENERIC;
  if (!(e instanceof ApiError)) return AM.generic;
  return AM_BY_MESSAGE[e.message] ?? AM[e.code ?? ''] ?? (e.status === 429 ? AM.RATE_LIMITED : e.status === 403 ? AM.FORBIDDEN : AM.generic);
}

/** Text for one form field the API rejected. */
export function fieldErrorText(e: ApiError, message: string): string {
  return isAmharic() ? AM_BY_MESSAGE[message] ?? AM[e.code ?? ''] ?? AM.VALIDATION_FAILED : message;
}
