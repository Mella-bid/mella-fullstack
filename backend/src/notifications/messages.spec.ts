import { MESSAGES, notice, noticeText } from './messages';

const slots = (text: readonly string[]) => new Set(text.join(' ').match(/\{\w+\}/g) ?? []);

describe('notification messages', () => {
  it.each(Object.entries(MESSAGES))('%s: the Amharic text only uses values the English one has', (_, { en, am }) => {
    for (const slot of slots(am)) expect(slots(en)).toContain(slot);
  });

  it('shows a stored notification in the reader’s language', () => {
    const n = notice('auction.outbid', { title: 'Phone {x}', amount: '500' });
    expect(noticeText(n, 'en').body).toBe('The highest bid is now 500 ETB.');
    expect(noticeText(n, 'am').body).toContain('500 ብር');
    expect(noticeText(n, 'am').title).toContain('Phone {x}');
  });

  it('keeps the saved text of notifications without a known key', () => {
    const old = { title: 'Old', body: 'News', messageKey: null, messageParams: null };
    expect(noticeText(old, 'am')).toEqual({ title: 'Old', body: 'News' });
    expect(noticeText({ ...old, messageKey: 'gone' }, 'am')).toEqual({ title: 'Old', body: 'News' });
  });
});
