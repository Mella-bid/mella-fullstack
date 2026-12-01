import { useTranslations } from 'next-intl';
import type { NotificationItem } from '@/types';

/**
 * Notifications carry a message key and its values, so they are shown in the language the person is
 * reading in now – not the one they used when the notification was created. Older notifications
 * (and any key this version does not know) fall back to the text stored with them.
 */
export function useNotificationText() {
  const t = useTranslations('notifications');
  return (n: Pick<NotificationItem, 'title' | 'body' | 'messageKey' | 'messageParams'>) => {
    const key = n.messageKey;
    if (!key || !t.has(`${key}.title` as never)) return { title: n.title, body: n.body };
    const values = Object.fromEntries(Object.entries(n.messageParams ?? {}).map(([k, v]) => [k, v == null ? '' : String(v)]));
    return { title: t(`${key}.title` as never, values as never), body: t(`${key}.body` as never, values as never) };
  };
}
