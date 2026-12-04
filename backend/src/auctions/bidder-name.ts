import { Prisma } from '@prisma/client';

/** What hiddenUsername() needs from a user. */
export const BIDDER_IDENTITY = { telegramId: true, telegramUsername: true } satisfies Prisma.UserSelect;

/**
 * A bidder's Telegram username with its middle hidden ("@abe•••in"): it shows a real person is bidding, but nobody
 * can use it to contact them. The dots never show how long the name is. Null without a linked Telegram username.
 */
export function hiddenUsername(u: { telegramId: string | null; telegramUsername: string | null }): string | null {
  const name = u.telegramId ? u.telegramUsername : null;
  if (!name) return null;
  const head = Math.min(3, Math.floor(name.length / 3));
  const tail = Math.min(2, Math.floor(name.length / 4));
  return `@${name.slice(0, head)}•••${name.slice(name.length - tail)}`;
}
