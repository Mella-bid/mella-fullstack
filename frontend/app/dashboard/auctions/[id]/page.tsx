import { getLocale } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { localizePath } from '@/i18n/routing';

/**
 * Older links (notifications, emails, Telegram messages) pointed here. Each auction now has one page,
 * where people register, pay and bid, so send them there in their language.
 */
export default async function AuctionRoomRedirect({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, locale] = await Promise.all([params, getLocale()]);
  redirect(localizePath(`/auctions/${encodeURIComponent(id)}`, locale));
}
