import { ApiError } from './api';

/**
 * Error text for API failures, in the language of the page. Kept here rather than in the message files
 * because errors are shown from event handlers and services, outside React's translation hooks.
 * Codes not listed here fall back to the API's own message.
 */
const TEXT = {
  en: {
    generic: 'Something went wrong. Please try again.',
    NETWORK: 'We could not reach Mella. Check your connection and try again.',
    INVALID_CREDENTIALS: 'The details you entered are not correct.',
    ACCOUNT_LOCKED: 'Too many failed attempts. Try again in a few minutes.',
    ACCOUNT_INACTIVE: 'This account is not active. Contact support for help.',
    DUPLICATE_ACCOUNT: 'Some details are already registered.',
    RATE_LIMITED: 'Too many requests. Wait a moment and try again.',
    FORBIDDEN: 'You do not have permission to do that.',
  },
  am: {
    generic: 'የሆነ ችግር ተፈጥሯል። እባክዎ እንደገና ይሞክሩ።',
    NETWORK: 'መላን ማግኘት አልቻልንም። ግንኙነትዎን ያረጋግጡ እና እንደገና ይሞክሩ።',
    INVALID_CREDENTIALS: 'ያስገቡት መረጃ ትክክል አይደለም።',
    ACCOUNT_LOCKED: 'በጣም ብዙ ያልተሳኩ ሙከራዎች ተደርገዋል። ከጥቂት ደቂቃዎች በኋላ እንደገና ይሞክሩ።',
    ACCOUNT_INACTIVE: 'ይህ መለያ ንቁ አይደለም። ለእርዳታ የድጋፍ ቡድኑን ያግኙ።',
    DUPLICATE_ACCOUNT: 'አንዳንድ መረጃዎች አስቀድመው ተመዝግበዋል።',
    RATE_LIMITED: 'በጣም ብዙ ጥያቄዎች ቀርበዋል። ትንሽ ቆይተው እንደገና ይሞክሩ።',
    FORBIDDEN: 'ይህን ለማድረግ ፈቃድ የለዎትም።',
  },
  ti: {
    generic: 'ገለ ጸገም ኣጋጢሙ። በጃኹም ደጊምኩም ፈትኑ።',
    NETWORK: 'ናብ መላ ክንበጽሕ ኣይከኣልናን። ርክብኩም ኣረጋግጹ እሞ ደጊምኩም ፈትኑ።',
    INVALID_CREDENTIALS: 'ዘእተኽምዎ ሓበሬታ ቅኑዕ ኣይኮነን።',
    ACCOUNT_LOCKED: 'ብዙሓት ዘይተዓወቱ ፈተነታት ተገይሮም። ድሕሪ ውሑዳት ደቓይቕ ደጊምኩም ፈትኑ።',
    ACCOUNT_INACTIVE: 'እዚ ሕሳብ ንጡፍ ኣይኮነን። ንሓገዝ ጉጅለ ደገፍ ተወከሱ።',
    DUPLICATE_ACCOUNT: 'ገለ ሓበሬታታት ኣቐዲሞም ተመዝጊቦም እዮም።',
    RATE_LIMITED: 'ብዙሓት ሕቶታት ቀሪቦም። ቁሩብ ጸኒሕኩም ደጊምኩም ፈትኑ።',
    FORBIDDEN: 'ነዚ ንምግባር ፍቓድ የብልኩምን።',
  },
  om: {
    generic: 'Rakkoon uumameera. Maaloo irra deebi’ii yaali.',
    NETWORK: 'Mella bira ga’uu hin dandeenye. Walqunnamtii kee mirkaneeffadhuutii irra deebi’ii yaali.',
    INVALID_CREDENTIALS: 'Odeeffannoon ati galchite sirrii miti.',
    ACCOUNT_LOCKED: 'Yaaliiwwan hin milkoofne baay’ee taasifamaniiru. Daqiiqaa muraasa booda irra deebi’ii yaali.',
    ACCOUNT_INACTIVE: 'Herregni kun hojii irra hin jiru. Gargaarsaaf garee deeggarsaa qunnami.',
    DUPLICATE_ACCOUNT: 'Odeeffannoon tokko tokko duraan galmaa’aniiru.',
    RATE_LIMITED: 'Gaaffiiwwan baay’een dhiyaataniiru. Xiqqoo turiitii irra deebi’ii yaali.',
    FORBIDDEN: 'Kana gochuuf hayyama hin qabdu.',
  },
} as const;

type Lang = keyof typeof TEXT;
type Code = keyof (typeof TEXT)['en'];

function pageLang(): Lang {
  const l = typeof document !== 'undefined' ? document.documentElement.lang : 'en';
  return (l in TEXT ? l : 'en') as Lang;
}

/** Localized text for an error thrown by the API client (or anything else). */
export function errorText(e: unknown, lang: Lang = pageLang()): string {
  const text = TEXT[lang];
  if (e instanceof ApiError) {
    if (e.code && e.code in text) return text[e.code as Code];
    if (e.status === 429) return text.RATE_LIMITED;
    if (e.status === 403) return text.FORBIDDEN;
    if (e.status >= 500) return text.generic;
    // Not a known code: the API's own message is more specific than a generic one.
    return e.message || text.generic;
  }
  return text.generic;
}
