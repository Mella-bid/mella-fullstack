import { SUPPORT_EMAIL } from '@/lib/utils';

/**
 * The business behind Mella, shown in the footer and on the legal pages. One place to change it.
 * The street address is provisional until the registered office address is confirmed.
 */
export const COMPANY = {
  name: 'Mella Bids',
  address: 'Xyz Building, Bole, Addis Ababa, Ethiopia',
  phone: '+251911121314',
  phoneDisplay: '+251 911 121 314',
  email: SUPPORT_EMAIL,
  website: 'mellabids.com',
} as const;
